"""Train bootstrap model: XGBoost point (log1p, early stopping trên val) + quantile P25/50/75.

Label = 4 nguồn niêm yết (config.LABEL_SOURCES — Checkpoint A). Test KHÔNG đụng ở đây
(§7.1: tune/chọn model chỉ trên val; test dành cho evaluate.py Phase D).

Artifact (models/): feature_pipeline.joblib, model_point.json, model_p{25,50,75}.json,
metadata.json (§9 — reproducibility đầy đủ). Chạy 2 lần cùng seed → cùng metric.

Chạy từ root ai-service:  python -m app.pricing.src.models.train
"""

import hashlib
import json
from datetime import datetime, timezone

import joblib
import numpy as np
import pandas as pd
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from xgboost import XGBRegressor

from app.pricing import config
from app.pricing.src.features.build_features import build_feature_pipeline
from app.pricing.src.models.baselines import MedianCategoryBaseline, make_linear_log

QUANTILES = [0.25, 0.50, 0.75]

XGB_PARAMS = {
    "n_estimators": 2000,
    "learning_rate": 0.05,
    "max_depth": 6,
    "min_child_weight": 5,
    "subsample": 0.8,
    "colsample_bytree": 0.8,
    "tree_method": "hist",
    "random_state": config.SEED,
    "early_stopping_rounds": 100,
}


def load_split(name: str) -> pd.DataFrame:
    df = pd.read_parquet(config.SPLITS_DIR / f"{name}.parquet")
    return df[df["source"].isin(config.LABEL_SOURCES)].reset_index(drop=True)


def metrics_vnd(y_true_vnd: np.ndarray, pred_vnd: np.ndarray) -> dict:
    """§7.3: MAE/RMSE/MAPE/R² ở THANG GIÁ THẬT (VND), không phải trên log."""
    err = y_true_vnd - pred_vnd
    return {
        "mae_vnd": float(mean_absolute_error(y_true_vnd, pred_vnd)),
        "rmse_vnd": float(np.sqrt(mean_squared_error(y_true_vnd, pred_vnd))),
        "mape_pct": float(np.mean(np.abs(err) / y_true_vnd) * 100),
        "r2": float(r2_score(y_true_vnd, pred_vnd)),
    }


def fit_conformal_tails(
    y_log: np.ndarray,
    p25_log: np.ndarray,
    p50_log: np.ndarray,
    p75_log: np.ndarray,
    target_coverage: float = 0.5,
) -> dict:
    """Conformal calibration 2 đuôi trên VAL (v3 §4 — sửa lỗi coverage 38,2% Phase D).

    Kiểu CQR per-tail: scale khoảng cách đuôi quanh P50 sao cho mỗi đuôi hụt đúng
    (1−coverage)/2 xác suất trên val. r_lo = (p50−y)/(p50−p25); P25' phủ y khi
    r_lo ≤ scale_lo → scale_lo = quantile(r_lo, 0.75) cho coverage 50%. Tương tự đuôi
    trên. Scale được phép <1 (khoảng quá rộng thì co lại), chặn ≥ 0.
    """
    eps = 1e-9
    q = 1 - (1 - target_coverage) / 2
    r_lo = (p50_log - y_log) / np.maximum(p50_log - p25_log, eps)
    r_hi = (y_log - p50_log) / np.maximum(p75_log - p50_log, eps)
    return {
        "scale_lo": max(float(np.quantile(r_lo, q)), 0.0),
        "scale_hi": max(float(np.quantile(r_hi, q)), 0.0),
        "target_coverage": target_coverage,
    }


def apply_conformal_tails(
    p25_log: np.ndarray, p50_log: np.ndarray, p75_log: np.ndarray, tails: dict
) -> tuple[np.ndarray, np.ndarray]:
    """Áp hệ số đuôi đã calibrate → (p25', p75') trên thang log. P50 giữ nguyên."""
    lo_gap = np.maximum(p50_log - p25_log, 0.0)
    hi_gap = np.maximum(p75_log - p50_log, 0.0)
    return p50_log - tails["scale_lo"] * lo_gap, p50_log + tails["scale_hi"] * hi_gap


def coverage(y: np.ndarray, lo: np.ndarray, hi: np.ndarray) -> float:
    """% giá thật nằm trong [lo, hi] (cùng thang)."""
    return float(np.mean((y >= lo) & (y <= hi)))


def dataset_hash() -> str:
    h = hashlib.sha256()
    for name in ["train", "val", "test"]:
        h.update((config.SPLITS_DIR / f"{name}.parquet").read_bytes())
    return h.hexdigest()[:16]


def train(mode: str = "bootstrap") -> dict:
    train_df, val_df = load_split("train"), load_split("val")
    y_tr = np.log1p(train_df["price_vnd"].to_numpy())
    y_val = np.log1p(val_df["price_vnd"].to_numpy())
    val_vnd = val_df["price_vnd"].to_numpy()

    pipe = build_feature_pipeline(mode, include_title=config.USE_TITLE_TFIDF)
    x_tr = pipe.fit_transform(train_df, y_tr)
    x_val = pipe.transform(val_df)

    point = XGBRegressor(**XGB_PARAMS)
    point.fit(x_tr, y_tr, eval_set=[(x_val, y_val)], verbose=False)

    quantile_models = {}
    for alpha in QUANTILES:
        q = XGBRegressor(
            **{**XGB_PARAMS, "objective": "reg:quantileerror", "quantile_alpha": alpha}
        )
        q.fit(x_tr, y_tr, eval_set=[(x_val, y_val)], verbose=False)
        quantile_models[alpha] = q

    # ---- conformal calibration 2 đuôi trên VAL (v3 §4) — service áp khi predict ----
    q_val_log = {a: m.predict(x_val) for a, m in quantile_models.items()}
    conformal_tails = fit_conformal_tails(
        y_val, q_val_log[0.25], q_val_log[0.50], q_val_log[0.75]
    )
    p25c, p75c = apply_conformal_tails(
        q_val_log[0.25], q_val_log[0.50], q_val_log[0.75], conformal_tails
    )
    coverage_val = {
        "before": coverage(y_val, q_val_log[0.25], q_val_log[0.75]),
        "after": coverage(y_val, p25c, p75c),
    }

    # ---- metric validation (thang VND) + baseline cùng bảng (§7.4) ----
    val_metrics = {
        "xgboost_point": metrics_vnd(val_vnd, np.expm1(point.predict(x_val))),
        "median_category": metrics_vnd(
            val_vnd, MedianCategoryBaseline().fit(train_df).predict(val_df)
        ),
    }
    linear = make_linear_log(mode).fit(train_df, y_tr)
    val_metrics["linear_log"] = metrics_vnd(val_vnd, np.expm1(linear.predict(val_df)))

    # ---- cold-start defaults cho service (§8 — KHÔNG hardcode magic number) ----
    grp_key = train_df["source"].astype(str) + "|" + train_df["category"].fillna(
        "__na__"
    ).astype(str)
    grp_q = train_df.groupby(grp_key)["price_vnd"].quantile([0.25, 0.5, 0.75]).unstack()
    # U3 (v3, phán quyết GATE E2): quantiles theo subcategory — phân khúc mịn hơn khi
    # request có subcategory; thiếu thì service fallback nhóm category như cũ.
    sub_key = grp_key + "|" + train_df["subcategory"].fillna("__na__").astype(str)
    sub_q = train_df.groupby(sub_key)["price_vnd"].quantile([0.25, 0.5, 0.75]).unstack()
    cold_defaults = {
        "seller_rating": float(train_df["seller_rating"].median()),
        "seller_reviews_count": 0,
        # thống kê giá train theo nhóm (source|category) — dùng cho tầng baseline/rule_based
        "group_price_quantiles_vnd": {
            k: [float(v[0.25]), float(v[0.5]), float(v[0.75])]
            for k, v in grp_q.iterrows()
        },
        "subcategory_price_quantiles_vnd": {
            k: [float(v[0.25]), float(v[0.5]), float(v[0.75])]
            for k, v in sub_q.iterrows()
            if not k.endswith("|__na__")  # nguồn không có subcategory → dùng nhóm category
        },
        "global_median_price_vnd": float(train_df["price_vnd"].median()),
        "global_price_quantiles_vnd": [
            float(train_df["price_vnd"].quantile(q)) for q in QUANTILES
        ],
        # biên phân phối train để service phát hiện out-of-distribution (§8 confidence)
        "description_length_p1_p99": [
            float(train_df["description_length"].quantile(0.01)),
            float(train_df["description_length"].quantile(0.99)),
        ],
    }

    # top factors toàn cục từ gain importance (giải thích nhanh khi serve;
    # SHAP chi tiết ở notebook 02 Phase D)
    gains = point.get_booster().get_score(importance_type="gain")
    feature_order = list(pipe.get_feature_names_out())
    top_factors = sorted(
        ((feature_order[int(k[1:])], v) for k, v in gains.items()),
        key=lambda kv: kv[1],
        reverse=True,
    )[:5]

    # ---- lưu artifact + metadata (§9) ----
    config.MODELS_DIR.mkdir(parents=True, exist_ok=True)
    joblib.dump(pipe, config.MODELS_DIR / "feature_pipeline.joblib")
    point.save_model(config.MODELS_DIR / "model_point.json")
    for alpha, q in quantile_models.items():
        q.save_model(config.MODELS_DIR / f"model_p{int(alpha * 100)}.json")

    metadata = {
        "model_type": "xgboost",
        "mode": mode,
        "include_title_tfidf": config.USE_TITLE_TFIDF,
        "label_sources": config.LABEL_SOURCES,
        "feature_order": feature_order,
        "global_top_factors": [{"feature": f, "gain": round(g, 2)} for f, g in top_factors],
        "target_transform": "log1p",
        "target_unit": "VND",
        "quantiles": QUANTILES,
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "seed": config.SEED,
        "exchange_rate": config.USD_TO_VND,
        "exchange_rate_date": config.EXCHANGE_RATE_DATE,
        "dataset_hash": dataset_hash(),
        "n_train": len(train_df),
        "n_val": len(val_df),
        "best_iteration_point": int(point.best_iteration),
        "cv_metrics": val_metrics,
        "conformal_tails": conformal_tails,
        "coverage_val_p25_p75": coverage_val,
        # beats_baseline quyết trên TEST bởi evaluate.py (§6.D) — chưa đụng test ở đây
        "beats_baseline": None,
        "cold_defaults": cold_defaults,
    }
    (config.MODELS_DIR / "metadata.json").write_text(
        json.dumps(metadata, indent=2, ensure_ascii=False)
    )

    # §6B: precompute stats mismatch guard 1 lần ở đây — service khỏi đọc parquet
    # + chạy regex 14K title ở mỗi process start (production nhiều replica).
    from app.pricing.src.features.mismatch import save_bootstrap_stats

    save_bootstrap_stats()
    return metadata


def load_artifacts() -> tuple:
    """Load lại artifact đã lưu → (feature_pipeline, point, {alpha: model}, metadata)."""
    pipe = joblib.load(config.MODELS_DIR / "feature_pipeline.joblib")
    point = XGBRegressor()
    point.load_model(config.MODELS_DIR / "model_point.json")
    quantiles = {}
    for alpha in QUANTILES:
        q = XGBRegressor()
        q.load_model(config.MODELS_DIR / f"model_p{int(alpha * 100)}.json")
        quantiles[alpha] = q
    metadata = json.loads((config.MODELS_DIR / "metadata.json").read_text())
    return pipe, point, quantiles, metadata


def main() -> None:
    metadata = train()
    print("== VAL metrics (thang VND, chưa đụng test) ==")
    print(json.dumps(metadata["cv_metrics"], indent=2))
    print(f"\nbest_iteration point model: {metadata['best_iteration_point']}")

    # verify §6.B: artifact load lại dự đoán được
    pipe, point, quantiles, _ = load_artifacts()
    sample = load_split("val").head(3)
    x = pipe.transform(sample)
    preds = {
        "p25": np.expm1(quantiles[0.25].predict(x)),
        "p50": np.expm1(quantiles[0.50].predict(x)),
        "p75": np.expm1(quantiles[0.75].predict(x)),
        "point": np.expm1(point.predict(x)),
    }
    print("\n== Reload artifact — dự đoán 3 record val (VND) ==")
    for k, v in preds.items():
        print(k, np.round(v).astype(int))


if __name__ == "__main__":
    main()
