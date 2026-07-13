"""Baseline (§0.5d): median-category + Linear trên log giá.

XGBoost phải thắng median-category ≥ 10% MAE trên data thật mới được chọn (luật §6.D
chốt trước khi nhìn số). Không thắng → dùng baseline, kết quả vẫn hợp lệ.
"""

import numpy as np
import pandas as pd
from sklearn.linear_model import Ridge
from sklearn.pipeline import Pipeline

from app.pricing.src.features.build_features import build_feature_pipeline


class MedianCategoryBaseline:
    """Dự đoán = median price_vnd của (source, category) trên TRAIN; fallback
    median source → median toàn cục. Cũng là logic tầng rule_based (§4.2)."""

    def fit(self, df: pd.DataFrame) -> "MedianCategoryBaseline":
        key = df["source"].astype(str) + "|" + df["category"].fillna("__na__").astype(str)
        self.by_group_ = df.groupby(key)["price_vnd"].median().to_dict()
        self.by_source_ = df.groupby(df["source"].astype(str))["price_vnd"].median().to_dict()
        self.global_ = float(df["price_vnd"].median())
        return self

    def predict(self, df: pd.DataFrame) -> np.ndarray:
        key = df["source"].astype(str) + "|" + df["category"].fillna("__na__").astype(str)
        out = key.map(self.by_group_)
        out = out.fillna(df["source"].astype(str).map(self.by_source_))
        return out.fillna(self.global_).to_numpy(dtype=float)


class MedianSubcategoryBaseline:
    """U3 (v3): baseline mạnh hơn — median price_vnd theo (source, category, subcategory)
    trên TRAIN; fallback (source, category) → source → global. Đây là baseline PHẢI
    thắng ở E2 (v3.1 §E: thắng median_category mà thua median_subcategory = thắng giả)."""

    def fit(self, df: pd.DataFrame) -> "MedianSubcategoryBaseline":
        sub_key = (
            df["source"].astype(str)
            + "|"
            + df["category"].fillna("__na__").astype(str)
            + "|"
            + df["subcategory"].fillna("__na__").astype(str)
        )
        self.by_sub_ = df.groupby(sub_key)["price_vnd"].median().to_dict()
        self.cat_fallback_ = MedianCategoryBaseline().fit(df)
        return self

    def predict(self, df: pd.DataFrame) -> np.ndarray:
        sub_key = (
            df["source"].astype(str)
            + "|"
            + df["category"].fillna("__na__").astype(str)
            + "|"
            + df["subcategory"].fillna("__na__").astype(str)
        )
        out = sub_key.map(self.by_sub_)
        fallback = pd.Series(self.cat_fallback_.predict(df), index=df.index)
        return out.fillna(fallback).to_numpy(dtype=float)

    def quantiles(self, df_train: pd.DataFrame, alphas=(0.25, 0.5, 0.75)) -> dict:
        """Khoảng giá empirical theo nhóm subcategory (phục vụ serve range + coverage E2)."""
        sub_key = (
            df_train["source"].astype(str)
            + "|"
            + df_train["category"].fillna("__na__").astype(str)
            + "|"
            + df_train["subcategory"].fillna("__na__").astype(str)
        )
        q = df_train.groupby(sub_key)["price_vnd"].quantile(list(alphas)).unstack()
        return {k: [float(v[a]) for a in alphas] for k, v in q.iterrows()}


def make_linear_log(mode: str = "bootstrap") -> Pipeline:
    """Linear trên log1p(price_vnd) — Ridge alpha=1.0 (L2 nhẹ vì one-hot cộng tuyến).
    Fit với y = log1p(price_vnd); predict trả về log, gọi np.expm1 để về VND."""
    return Pipeline([
        ("features", build_feature_pipeline(mode)),
        ("linear", Ridge(alpha=1.0)),
    ])
