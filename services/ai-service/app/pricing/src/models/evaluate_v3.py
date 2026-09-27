"""Benchmark v3 (GATE E2) — bảng 6 model trên fiverr_offers TEST → reports/metrics_v3.json.

Quyết định đã chốt TRƯỚC khi nhìn số (v3 §4 + v3.1 §A1, Tuấn duyệt):
- Benchmark chính = fiverr_offers (nguồn duy nhất có subcategory; xem GATE E0).
- Metric QUYẾT ĐỊNH: MedAE test (VND) + within-subcategory MedAE lift, ngưỡng ≥10%.
- GATE chặn: Spearman ≥ baseline VÀ coverage [P25,P75] sau conformal ∈ [45%,55%].
- MAE/RMSE/MAPE/R² chỉ tham chiếu (Phase D chứng minh MAE/R² hỏng vì đuôi dài).
- Luật chọn model: (1) XGBoost v3 thắng nếu MedAE < median_subcategory ≥10% và ≤ kNN-comps
  và qua gate chặn; (2) kNN-comps thắng XGBoost → serve kNN-comps; (3) không gì thắng
  ≥10% → serve median_subcategory + range (kết luận hợp lệ, ghi giới hạn).
- XGBoost v3 CHỈ dùng feature verdict KEEP/WATCH của GATE E0.5 (= {subcategory}).
  Ablation nhóm +U1/+U2 để kiểm chéo lần cuối việc FUA DROP từng feature lẻ.

Chạy từ root ai-service:  python -m app.pricing.src.models.evaluate_v3
KHÔNG tự sửa models/metadata.json — serving chỉ đổi sau khi Tuấn duyệt GATE E2.
"""

import json
from datetime import datetime, timezone

import numpy as np
import pandas as pd
import xgboost as xgb
from scipy.stats import spearmanr

from app.pricing import config
from app.pricing.src.features.build_features import build_feature_pipeline
from app.pricing.src.features.comps import CompsEncoder
from app.pricing.src.features.text_features import extract_features
from app.pricing.src.models.baselines import (
    MedianCategoryBaseline,
    MedianSubcategoryBaseline,
    make_linear_log,
)
from app.pricing.src.models.effort_model import (
    EffortModel,
    load_effort_labels,
    normalize_title,
)
from app.pricing.src.models.train import (
    XGB_PARAMS,
    apply_conformal_tails,
    coverage,
    fit_conformal_tails,
)

BENCH_SOURCE = "fiverr_offers"
IMPROVEMENT_REQUIRED_PCT = 10.0  # §A1
COVERAGE_GATE = (0.45, 0.55)  # §A1

# XGBoost cho biến thể feature-set v3 (categorical native, tham số khớp FUA E0.5)
XGB_V3_PARAMS = {
    "n_estimators": 400, "learning_rate": 0.05, "max_depth": 6, "subsample": 0.9,
    "colsample_bytree": 0.9, "min_child_weight": 5, "random_state": config.SEED,
    "tree_method": "hist", "enable_categorical": True, "verbosity": 0,
}


def medae(y: np.ndarray, p: np.ndarray) -> float:
    return float(np.median(np.abs(y - p)))


def full_metrics(y_vnd: np.ndarray, p_vnd: np.ndarray) -> dict:
    """MedAE (quyết định) + Spearman (gate) + MAE/RMSE/MAPE/R² (tham chiếu)."""
    err = y_vnd - p_vnd
    ss_tot = float(np.sum((y_vnd - y_vnd.mean()) ** 2))
    return {
        "medae_vnd": medae(y_vnd, p_vnd),
        "spearman": float(spearmanr(y_vnd, p_vnd).statistic),
        "mae_vnd": float(np.mean(np.abs(err))),
        "rmse_vnd": float(np.sqrt(np.mean(err**2))),
        "mape_pct": float(np.mean(np.abs(err) / y_vnd) * 100),
        "r2": 1.0 - float(np.sum(err**2)) / ss_tot,
    }


def within_subcategory_lift(
    test_df: pd.DataFrame, y_vnd: np.ndarray, pred: np.ndarray, pred_base: np.ndarray,
    min_group: int = 5,
) -> float:
    """MedAE lift so với baseline NGAY TRONG từng subcategory, trung bình trọng số n.

    Đây là bằng chứng DUY NHẤT của "thông minh hơn phân khúc" (§A1): dương = model
    tốt hơn median_subcategory bên trong chính các nhóm mà baseline đã biết.
    """
    key = test_df["category"].astype(str) + "|" + test_df["subcategory"].astype(str)
    lifts, weights = [], []
    for _, idx in pd.Series(range(len(test_df))).groupby(key.to_numpy()):
        if len(idx) < min_group:
            continue
        i = idx.to_numpy()
        base_g = medae(y_vnd[i], pred_base[i])
        if base_g <= 0:
            continue
        lifts.append(100.0 * (base_g - medae(y_vnd[i], pred[i])) / base_g)
        weights.append(len(i))
    return float(np.average(lifts, weights=weights)) if lifts else float("nan")


def _load_bench_splits() -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame]:
    out = []
    for name in ["train", "val", "test"]:
        df = pd.read_parquet(config.SPLITS_DIR / f"{name}.parquet")
        out.append(df[df["source"] == BENCH_SOURCE].reset_index(drop=True))
    return tuple(out)


def _build_v3_candidates(
    tr: pd.DataFrame, others: list[pd.DataFrame], y_tr_log: np.ndarray
) -> list[pd.DataFrame]:
    """Feature ứng viên v3 (như FUA E0.5) cho tr + các split khác — dùng cho ablation nhóm.

    Encoder fit CHỈ trên tr; effort model loại title trùng val/test (§C.2).
    """
    sub_dtype = pd.CategoricalDtype(sorted(tr["subcategory"].astype(str).unique()))
    cat_dtype = pd.CategoricalDtype(sorted(tr["category"].astype(str).unique()))
    comps = CompsEncoder()
    comps_tr = comps.fit_transform(tr, y_tr_log)

    val_all = pd.read_parquet(config.SPLITS_DIR / "val.parquet", columns=["title"])
    test_all = pd.read_parquet(config.SPLITS_DIR / "test.parquet", columns=["title"])
    exclude = set(
        normalize_title(pd.concat([val_all["title"], test_all["title"]], ignore_index=True))
    )
    effort = EffortModel().fit(load_effort_labels(), exclude_titles=exclude)

    comps_cols = ["comps_median_price", "comps_p25", "comps_p75",
                  "comps_mean_distance", "n_comps_close"]

    def build(df: pd.DataFrame, comps_feats: np.ndarray) -> pd.DataFrame:
        out = pd.DataFrame(index=df.index)
        out["subcategory"] = df["subcategory"].astype(str).astype(sub_dtype)
        out["category"] = df["category"].astype(str).astype(cat_dtype)
        out[comps_cols] = comps_feats
        u2a = extract_features(df)
        out[u2a.columns] = u2a
        out[effort.feature_names_] = effort.predict(df)
        return out

    frames = [build(tr, comps_tr)]
    frames += [build(df, comps.transform(df)) for df in others]
    return frames


def evaluate_v3() -> dict:
    tr, va, te = _load_bench_splits()
    y_tr_log = np.log1p(tr["price_vnd"].to_numpy())
    y_va_log = np.log1p(va["price_vnd"].to_numpy())
    y_te_vnd = te["price_vnd"].to_numpy()

    # ================= 6 MODEL BẢNG CHÍNH =================
    preds: dict[str, np.ndarray] = {}
    intervals: dict[str, dict] = {}  # {model: {"val": (p25,p50,p75) log, "test": ...}}

    # 1–2. median baselines (khoảng giá = empirical P25/P75 của nhóm train)
    base_cat = MedianCategoryBaseline().fit(tr)
    base_sub = MedianSubcategoryBaseline().fit(tr)
    preds["median_category"] = base_cat.predict(te)
    preds["median_subcategory"] = base_sub.predict(te)

    def group_quantile_interval(df_query: pd.DataFrame) -> tuple[np.ndarray, ...]:
        q = base_sub.quantiles(tr)
        key = (
            df_query["source"].astype(str)
            + "|" + df_query["category"].fillna("__na__").astype(str)
            + "|" + df_query["subcategory"].fillna("__na__").astype(str)
        )
        glob = [float(tr["price_vnd"].quantile(a)) for a in (0.25, 0.5, 0.75)]
        rows = np.array([q.get(k, glob) for k in key])
        return tuple(np.log1p(rows[:, i]) for i in range(3))

    intervals["median_subcategory"] = {
        "val": group_quantile_interval(va),
        "test": group_quantile_interval(te),
    }

    # 3. kNN-comps (k=10): chính oracle probe, giờ là model ứng viên (§4 v3)
    comps_model = CompsEncoder()
    comps_va = comps_model.fit(tr, y_tr_log).transform(va)
    comps_te = comps_model.transform(te)
    preds["knn_comps"] = np.expm1(comps_te[:, 0])
    intervals["knn_comps"] = {
        "val": (comps_va[:, 1], comps_va[:, 0], comps_va[:, 2]),
        "test": (comps_te[:, 1], comps_te[:, 0], comps_te[:, 2]),
    }

    # 4. Linear(log) — tham chiếu (feature v2)
    linear = make_linear_log().fit(tr, y_tr_log)
    preds["linear_log"] = np.expm1(linear.predict(te))

    # 5. XGBoost v2-features (pipeline v2 + title TF-IDF, train lại trên benchmark set)
    pipe_v2 = build_feature_pipeline("bootstrap", include_title=config.USE_TITLE_TFIDF)
    x_tr_v2 = pipe_v2.fit_transform(tr, y_tr_log)
    m_v2 = xgb.XGBRegressor(**XGB_PARAMS)
    m_v2.fit(x_tr_v2, y_tr_log, eval_set=[(pipe_v2.transform(va), y_va_log)], verbose=False)
    preds["xgboost_v2_features"] = np.expm1(m_v2.predict(pipe_v2.transform(te)))

    # 6. XGBoost v3-features = CHỈ feature KEEP/WATCH của GATE E0.5 ({subcategory})
    cand_tr, cand_va, cand_te = _build_v3_candidates(tr, [va, te], y_tr_log)
    v3_features = ["subcategory"]

    def fit_xgb(cols: list[str]) -> tuple[np.ndarray, np.ndarray, xgb.XGBRegressor]:
        m = xgb.XGBRegressor(**XGB_V3_PARAMS).fit(cand_tr[cols], y_tr_log)
        return (
            np.expm1(m.predict(cand_te[cols])),
            np.expm1(m.predict(cand_va[cols])),
            m,
        )

    preds["xgboost_v3_features"], _, m_v3 = fit_xgb(v3_features)

    # quantile XGBoost v3 cho khoảng giá + conformal
    q_va, q_te = {}, {}
    for alpha in (0.25, 0.50, 0.75):
        mq = xgb.XGBRegressor(
            **{**XGB_V3_PARAMS, "objective": "reg:quantileerror", "quantile_alpha": alpha}
        ).fit(cand_tr[v3_features], y_tr_log)
        q_va[alpha] = mq.predict(cand_va[v3_features])
        q_te[alpha] = mq.predict(cand_te[v3_features])
    intervals["xgboost_v3_features"] = {
        "val": (q_va[0.25], q_va[0.50], q_va[0.75]),
        "test": (q_te[0.25], q_te[0.50], q_te[0.75]),
    }

    # ================= METRIC + LIFT =================
    main_table = {}
    for name, p in preds.items():
        m = full_metrics(y_te_vnd, p)
        m["within_subcategory_medae_lift_pct"] = within_subcategory_lift(
            te, y_te_vnd, p, preds["median_subcategory"]
        )
        main_table[name] = m

    # ================= CONFORMAL + COVERAGE (§A1 gate chặn) =================
    coverage_report = {}
    for name, iv in intervals.items():
        p25v, p50v, p75v = iv["val"]
        tails = fit_conformal_tails(y_va_log, p25v, p50v, p75v)
        p25t, p50t, p75t = iv["test"]
        lo, hi = apply_conformal_tails(p25t, p50t, p75t, tails)
        y_te_log = np.log1p(y_te_vnd)
        coverage_report[name] = {
            "before": coverage(y_te_log, np.minimum(p25t, p75t), np.maximum(p25t, p75t)),
            "after": coverage(y_te_log, lo, hi),
            "tails": tails,
        }

    # ================= ABLATION NHÓM (kiểm chéo FUA) =================
    u2_cols = [c for c in cand_tr.columns
               if c.startswith(("n_", "tech_", "scope_", "title_", "desc_", "has_",
                                "predicted_effort"))]
    u1_cols = [c for c in cand_tr.columns if c.startswith("comps_") or c == "n_comps_close"]
    ablation = {}
    for label, cols in [
        ("subcategory_only (v3)", v3_features),
        ("+U1 comps", v3_features + u1_cols),
        ("+U2 text/effort", v3_features + u2_cols),
        ("+U1+U2+category (full)", list(cand_tr.columns)),
    ]:
        p_te, _, _ = fit_xgb(cols)
        ablation[label] = {
            "medae_vnd": medae(y_te_vnd, p_te),
            "n_features": len(cols),
        }

    # SHAP top factors của XGBoost v3 (native pred_contribs — deterministic)
    dm = xgb.DMatrix(cand_te[v3_features], enable_categorical=True)
    contribs = m_v3.get_booster().predict(dm, pred_contribs=True)
    shap_top = sorted(
        zip(v3_features, np.abs(contribs[:, :-1]).mean(axis=0)),
        key=lambda kv: kv[1], reverse=True,
    )

    # ================= LUẬT QUYẾT ĐỊNH (chốt trước) =================
    base = main_table["median_subcategory"]
    verdicts = {}
    for name in ["xgboost_v3_features", "knn_comps"]:
        m = main_table[name]
        gain = 100.0 * (base["medae_vnd"] - m["medae_vnd"]) / base["medae_vnd"]
        cov = coverage_report[name]["after"]
        verdicts[name] = {
            "medae_gain_vs_subcategory_pct": round(gain, 2),
            "lift_pct": round(m["within_subcategory_medae_lift_pct"], 2),
            "spearman_ge_baseline": bool(m["spearman"] >= base["spearman"]),
            "coverage_after_in_gate": bool(COVERAGE_GATE[0] <= cov <= COVERAGE_GATE[1]),
            "wins": bool(
                gain >= IMPROVEMENT_REQUIRED_PCT
                and m["within_subcategory_medae_lift_pct"] >= IMPROVEMENT_REQUIRED_PCT
                and m["spearman"] >= base["spearman"]
                and COVERAGE_GATE[0] <= cov <= COVERAGE_GATE[1]
            ),
        }

    if verdicts["xgboost_v3_features"]["wins"] and (
        main_table["xgboost_v3_features"]["medae_vnd"]
        <= main_table["knn_comps"]["medae_vnd"]
    ):
        recommended = "xgboost_v3"
    elif verdicts["knn_comps"]["wins"]:
        recommended = "knn_comps"
    else:
        recommended = "median_subcategory_baseline"

    # ================= BẢNG PHỤ: pooled + per-source =================
    train_all = pd.read_parquet(config.SPLITS_DIR / "train.parquet")
    test_all = pd.read_parquet(config.SPLITS_DIR / "test.parquet")
    train_all = train_all[train_all["source"].isin(config.LABEL_SOURCES)]
    test_all = test_all[test_all["source"].isin(config.LABEL_SOURCES)]
    # khử 200 title Upwork trùng chéo nguồn vắt qua split (GATE E0 mục 7)
    norm_tr = set(normalize_title(train_all["title"]))
    dup_mask = normalize_title(test_all["title"]).isin(norm_tr) & test_all["source"].isin(
        ["upwork_2024", "upwork_hashiromer"]
    )
    test_all = test_all[~dup_mask]
    base_pool = MedianCategoryBaseline().fit(train_all)
    secondary = {
        "note": "pooled 4 nguồn — chỉ tham chiếu, KHÔNG ra luật (thang giá khác nhau)",
        "n_test_after_cross_upwork_dedup": len(test_all),
        "n_cross_upwork_dups_removed": int(dup_mask.sum()),
        "pooled_median_category_medae_vnd": medae(
            test_all["price_vnd"].to_numpy(), base_pool.predict(test_all)
        ),
        "per_source_median_category_medae_vnd": {},
    }
    for src in config.LABEL_SOURCES:
        sub = test_all[test_all["source"] == src]
        secondary["per_source_median_category_medae_vnd"][src] = {
            "n": len(sub),
            "medae_vnd": medae(sub["price_vnd"].to_numpy(), base_pool.predict(sub)),
        }

    report = {
        "evaluated_at": datetime.now(timezone.utc).isoformat(),
        "protocol": (
            "benchmark chính CHỈ fiverr_offers; metric quyết định MedAE + "
            "within-subcategory lift >=10%; gate Spearman + coverage [45,55]% (v3.1 §A1)"
        ),
        "benchmark_source": BENCH_SOURCE,
        "n_train": len(tr),
        "n_val": len(va),
        "n_test": len(te),
        "main_table": main_table,
        "coverage_p25_p75": {
            k: {"before": round(v["before"], 4), "after": round(v["after"], 4),
                "tails": v["tails"]}
            for k, v in coverage_report.items()
        },
        "ablation_groups_medae": ablation,
        "xgb_v3_features_used": v3_features,
        "xgb_v3_shap_top": [[f, float(s)] for f, s in shap_top],
        "decision_rule_verdicts": verdicts,
        "recommended_serving_model": recommended,
        "secondary_tables": secondary,
    }
    config.REPORTS_DIR.mkdir(parents=True, exist_ok=True)
    (config.REPORTS_DIR / "metrics_v3.json").write_text(
        json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    return report


def apply_serving_decision() -> dict:
    """Ghi phán quyết GATE E2 (Tuấn duyệt 2026-07-12) vào models/metadata.json.

    Chạy SAU khi Tuấn duyệt gate + SAU khi retrain artifact (train.py) — không tự
    động trong evaluate_v3() để giữ đúng phase-gate.
    """
    report = json.loads(
        (config.REPORTS_DIR / "metrics_v3.json").read_text(encoding="utf-8")
    )
    meta_path = config.MODELS_DIR / "metadata.json"
    meta = json.loads(meta_path.read_text(encoding="utf-8"))
    main_tbl = report["main_table"]
    meta["beats_baseline"] = False  # service tự chuyển tầng baseline (§8)
    meta["serving_model"] = "median_subcategory_baseline"
    meta["research_benchmark_model"] = "xgboost_point + quantile (title TF-IDF)"
    meta["benchmark_v3"] = {
        "gate": "E2 (Tuấn duyệt 2026-07-12)",
        "benchmark_source": report["benchmark_source"],
        "decision_metric": "MedAE + within-subcategory MedAE lift >=10% (v3.1 §A1)",
        "median_subcategory_medae_vnd": main_tbl["median_subcategory"]["medae_vnd"],
        "xgboost_v3_medae_vnd": main_tbl["xgboost_v3_features"]["medae_vnd"],
        "knn_comps_medae_vnd": main_tbl["knn_comps"]["medae_vnd"],
        "verdicts": report["decision_rule_verdicts"],
        "recommended": report["recommended_serving_model"],
        "limitation": (
            "proxy Fiverr text=title ngắn: không tín hiệu vượt subcategory >=10%; "
            "kỳ vọng cải thiện ở marketplace_mode với evidence artifact thật"
        ),
    }
    meta_path.write_text(json.dumps(meta, indent=2, ensure_ascii=False), encoding="utf-8")
    return meta["benchmark_v3"]


def main() -> None:
    report = evaluate_v3()
    print(json.dumps(
        {k: report[k] for k in ["main_table", "decision_rule_verdicts",
                                "recommended_serving_model"]},
        indent=2, ensure_ascii=False,
    ))


if __name__ == "__main__":
    main()
