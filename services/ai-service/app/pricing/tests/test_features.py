"""Test build_features (§5): 2 chế độ schema; cold-start không crash; cờ missing đúng."""

import numpy as np
import pandas as pd
import pytest

from app.pricing.src.features.build_features import (
    build_feature_pipeline,
    keyword_complexity_score,
)


def toy_train() -> tuple[pd.DataFrame, np.ndarray]:
    df = pd.DataFrame(
        {
            "source": ["fiverr_offers"] * 4 + ["upwork_2024"] * 4,
            "category": ["Tech", "Tech", "Design", "Design", "Tech", "Tech", None, None],
            "description_length": [50, 80, 120, 40, 300, 500, 250, 90],
            "seller_rating": [5.0, 4.8, np.nan, 4.9, np.nan, np.nan, np.nan, np.nan],
            "seller_reviews_count": [10, 1000, np.nan, 5, np.nan, np.nan, np.nan, np.nan],
        }
    )
    y = np.log1p(np.array([100, 120, 300, 250, 500, 700, 90, 60]) * 26_000.0)
    return df, y


def test_bootstrap_pipeline_shape_va_ten_feature():
    df, y = toy_train()
    pipe = build_feature_pipeline("bootstrap")
    xt = pipe.fit_transform(df, y)
    names = list(pipe.get_feature_names_out())
    assert xt.shape == (len(df), len(names))
    assert np.isfinite(xt).all()
    # đủ các khối: log desc, rating + cờ, reviews + cờ, similar + cờ fallback, onehot
    assert any("similar_price_loo_log" in n for n in names)
    assert any("missingindicator" in n.lower() for n in names)


def test_marketplace_mode_them_2_feature():
    df, y = toy_train()
    df["file_size_kb"] = [100, 200, 50, 400, 1000, 20, 300, 80]
    df["keyword_complexity_score"] = [0.1, 0.5, 0.2, 0.9, 0.3, 0.4, 0.0, 1.0]
    boot = build_feature_pipeline("bootstrap").fit_transform(df, y)
    market = build_feature_pipeline("marketplace").fit_transform(df, y)
    assert market.shape[1] == boot.shape[1] + 2


def test_coldstart_khong_crash():
    """Record mới: category chưa từng thấy, không rating/reviews, không source →
    transform vẫn ra số hữu hạn + cờ fallback bật (§8)."""
    df, y = toy_train()
    pipe = build_feature_pipeline("bootstrap")
    pipe.fit(df, y)
    cold = pd.DataFrame(
        {
            "category": ["BRAND_NEW_CATEGORY"],
            "description_length": [100],
            "seller_rating": [np.nan],
            "seller_reviews_count": [np.nan],
        }
    )
    out = pipe.transform(cold)
    assert np.isfinite(out).all()
    names = list(pipe.get_feature_names_out())
    assert out[0, names.index("similar__similar_price_fallback")] == 1.0


def test_mode_sai_bao_loi():
    with pytest.raises(ValueError):
        build_feature_pipeline("foo")


def test_keyword_complexity_score_dinh_nghia_43():
    assert keyword_complexity_score("", "SOURCE_CODE") == 0.0
    dense = "microservice kubernetes oauth payment encryption api"
    sparse = "hello world nothing technical here at all"
    assert keyword_complexity_score(dense, "SOURCE_CODE") > keyword_complexity_score(
        sparse, "SOURCE_CODE"
    )
    assert 0.0 <= keyword_complexity_score(dense * 100, "SOURCE_CODE") <= 1.0