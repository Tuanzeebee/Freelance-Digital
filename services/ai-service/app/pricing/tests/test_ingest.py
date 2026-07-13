"""Test ingest (§5): schema chuẩn; KHÔNG còn hourly trong label; giá > 0; quy đổi VND đúng.

Test artifact-based: đọc data/interim/labels.parquet do `python -m app.pricing.src.data.ingest`
sinh ra (skip nếu chưa chạy ingest — CI không có raw data). Loader nhỏ (Fiverr) test trực tiếp.
"""

import numpy as np
import pandas as pd
import pytest

from app.pricing import config
from app.pricing.src.data import ingest

LABELS_PATH = config.INTERIM_DIR / "labels.parquet"

needs_labels = pytest.mark.skipif(
    not LABELS_PATH.exists(), reason="chưa chạy ingest (không có raw data local)"
)
needs_raw = pytest.mark.skipif(
    not (config.DATA_DIR / config.RAW_SOURCES["fiverr_offers"][0]).exists(),
    reason="không có raw data local",
)


@pytest.fixture(scope="module")
def labels() -> pd.DataFrame:
    return pd.read_parquet(LABELS_PATH)


def test_parse_count():
    out = ingest._parse_count(pd.Series(["1k+", "56", "nul", "2,300"]))
    assert out.tolist()[:2] == [1000.0, 56.0]
    assert np.isnan(out.iloc[2])
    assert out.iloc[3] == 2300.0


@needs_labels
def test_schema_chuan(labels):
    assert set(ingest.FINAL_COLS + ["price_vnd"]) <= set(labels.columns)
    assert set(labels["source"].unique()) == set(config.RAW_SOURCES)


@needs_labels
def test_khong_con_hourly_trong_label(labels):
    assert (labels["price_type"] == "fixed").all()


@needs_labels
def test_gia_duong_va_trong_nguong(labels):
    assert (labels["price_usd"] >= config.PRICE_MIN_USD).all()
    assert labels["price_usd"].notna().all()


@needs_labels
def test_quy_doi_vnd_dung_ty_gia(labels):
    np.testing.assert_allclose(
        labels["price_vnd"], labels["price_usd"] * config.USD_TO_VND
    )


@needs_labels
def test_du_nguong_train(labels):
    """§6 Checkpoint A gate: < MIN_CLEAN_LABELS record thật → không được train."""
    assert len(labels) >= config.MIN_CLEAN_LABELS


@needs_raw
def test_loader_fiverr_offers():
    df = ingest.load_fiverr_offers()
    assert list(df.columns) == ingest.FINAL_COLS
    rating = df["seller_rating"].dropna()
    assert ((rating >= 0) & (rating <= 5)).all()
    assert df["category"].notna().all()


@needs_raw
def test_loader_fiverr_gigs_seller_tu_url():
    df = ingest.load_fiverr_gigs()
    # seller username extract được từ Title_URL cho đa số record (alignment raw↔cleaned)
    assert df["seller_id"].notna().mean() > 0.9
    assert (df["price_type"] == "fixed").all()
