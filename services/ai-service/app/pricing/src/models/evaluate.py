"""Đánh giá cuối theo protocol §7 — CHỈ trên TEST chưa đụng, thang VND.

Sinh reports/metrics.json:
- Bảng benchmark: median-category vs Linear(log) vs XGBoost (MAE/RMSE/MAPE/R²).
- Ablation: XGBoost with/without similar_assets_avg_price (§0.2).
- Coverage: % giá thật nằm trong [P25, P75] dự đoán (~50% nếu quantile calibrate tốt).
- beats_baseline theo luật §6.D (chốt TRƯỚC khi nhìn số): XGBoost chỉ được chọn nếu
  MAE giảm ≥ 10% so với median-category. Ghi ngược vào models/metadata.json để
  service tự chuyển tầng phục vụ.
- R² > 0.95 trên data thật → cờ đỏ rò rỉ (§7.5).

Chạy từ root ai-service:  python -m app.pricing.src.models.evaluate
"""

import json
from datetime import datetime, timezone

import numpy as np
from xgboost import XGBRegressor

from app.pricing import config
from app.pricing.src.features.build_features import build_feature_pipeline
from app.pricing.src.models.baselines import MedianCategoryBaseline, make_linear_log
from app.pricing.src.models.train import (
    XGB_PARAMS,
    load_artifacts,
    load_split,
    metrics_vnd,
)

MAE_IMPROVEMENT_REQUIRED = 0.10  # §6.D — luật chốt trước, không chỉnh sau khi thấy số
R2_LEAKAGE_THRESHOLD = 0.95  # §7.5


def evaluate() -> dict:
    train_df, val_df, test_df = load_split("train"), load_split("val"), load_split("test")
    y_tr = np.log1p(train_df["price_vnd"].to_numpy())
    y_val = np.log1p(val_df["price_vnd"].to_numpy())
    test_vnd = test_df["price_vnd"].to_numpy()

    # ---- 3 model trong CÙNG bảng (§7.4) ----
    pipe, point, quantiles, metadata = load_artifacts()
    x_test = pipe.transform(test_df)

    results = {
        "median_category": metrics_vnd(
            test_vnd, MedianCategoryBaseline().fit(train_df).predict(test_df)
        ),
        "linear_log": metrics_vnd(
            test_vnd, np.expm1(make_linear_log().fit(train_df, y_tr).predict(test_df))
        ),
        "xgboost_point": metrics_vnd(test_vnd, np.expm1(point.predict(x_test))),
    }

    # ---- ablation (§6.D): similar_assets_avg_price và title TF-IDF (vòng cải thiện) ----
    def _train_variant(**pipe_kwargs) -> dict:
        p = build_feature_pipeline("bootstrap", **pipe_kwargs)
        x_tr = p.fit_transform(train_df, y_tr)
        m = XGBRegressor(**XGB_PARAMS)
        m.fit(x_tr, y_tr, eval_set=[(p.transform(val_df), y_val)], verbose=False)
        return metrics_vnd(test_vnd, np.expm1(m.predict(p.transform(test_df))))

    use_title = bool(metadata.get("include_title_tfidf", False))
    ablation = {
        "with_similar": results["xgboost_point"],
        "without_similar": _train_variant(include_similar=False, include_title=use_title),
    }
    ablation_title = {
        "with_title": results["xgboost_point"] if use_title else None,
        "without_title": _train_variant(include_title=False),
    }

    # ---- coverage [P25, P75] (§7.7) ----
    q_preds = np.sort(
        np.column_stack([np.expm1(m.predict(x_test)) for m in quantiles.values()]), axis=1
    )
    coverage = float(np.mean((test_vnd >= q_preds[:, 0]) & (test_vnd <= q_preds[:, 2])))

    # ---- luật quyết định §6.D ----
    mae_median = results["median_category"]["mae_vnd"]
    mae_xgb = results["xgboost_point"]["mae_vnd"]
    mae_reduction = (mae_median - mae_xgb) / mae_median
    beats_baseline = bool(mae_reduction >= MAE_IMPROVEMENT_REQUIRED)

    per_source = {}
    for src in config.LABEL_SOURCES:
        mask = (test_df["source"] == src).to_numpy()
        per_source[src] = {
            "n": int(mask.sum()),
            "xgboost_mae_vnd": float(
                np.mean(np.abs(test_vnd[mask] - np.expm1(point.predict(x_test[mask]))))
            ),
        }

    report = {
        "evaluated_at": datetime.now(timezone.utc).isoformat(),
        "protocol": "test-only, thang VND, split group-aware, luật MAE -10% chốt trước",
        "n_test": len(test_df),
        "label_sources": config.LABEL_SOURCES,
        "test_metrics": results,
        "artifact_include_title_tfidf": use_title,
        "ablation_similar_price": ablation,
        "ablation_title_tfidf": ablation_title,
        "coverage_p25_p75": coverage,
        "mae_reduction_vs_median_pct": round(mae_reduction * 100, 2),
        "mae_improvement_required_pct": MAE_IMPROVEMENT_REQUIRED * 100,
        "beats_baseline": beats_baseline,
        "r2_leakage_flag": bool(
            results["xgboost_point"]["r2"] > R2_LEAKAGE_THRESHOLD
        ),
        "per_source_test": per_source,
    }

    config.REPORTS_DIR.mkdir(parents=True, exist_ok=True)
    (config.REPORTS_DIR / "metrics.json").write_text(
        json.dumps(report, indent=2, ensure_ascii=False)
    )

    # service đọc beats_baseline từ metadata → tầng phục vụ nhất quán với benchmark (§9).
    # Checkpoint D (Tuấn duyệt 2026-07-11): serve median-category; XGBoost+title giữ làm
    # research benchmark + khung marketplace_mode, KHÔNG phục vụ giá thật ở bootstrap.
    metadata["beats_baseline"] = beats_baseline
    metadata["serving_model"] = "xgboost" if beats_baseline else "median_category_baseline"
    metadata["research_benchmark_model"] = "xgboost_point + quantile (title TF-IDF)"
    (config.MODELS_DIR / "metadata.json").write_text(
        json.dumps(metadata, indent=2, ensure_ascii=False)
    )
    return report


def main() -> None:
    report = evaluate()
    print(json.dumps(report, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
