"""Test chống rò rỉ (§0 bug 1+2 + §7.2).

- Split group-aware: không seller/org nào xuất hiện ở 2 split; splits rời nhau, phủ đủ.
- SimilarPriceEncoder: LOO trên train KHÔNG chứa chính record; singleton không lộ giá tự thân.
"""

import numpy as np
import pandas as pd
import pytest

from app.pricing import config
from app.pricing.src.features.build_features import SimilarPriceEncoder

SPLIT_NAMES = ["train", "val", "test"]

needs_splits = pytest.mark.skipif(
    not (config.SPLITS_DIR / "train.parquet").exists(),
    reason="chưa chạy ingest (không có raw data local)",
)


@pytest.fixture(scope="module")
def splits() -> dict[str, pd.DataFrame]:
    return {
        name: pd.read_parquet(config.SPLITS_DIR / f"{name}.parquet")
        for name in SPLIT_NAMES
    }


@needs_splits
def test_khong_seller_nao_o_hai_split(splits):
    def group_keys(df: pd.DataFrame) -> set[str]:
        sub = df[df["group_id"].notna()]
        return set(sub["source"] + ":" + sub["group_id"].astype(str))

    keys = {name: group_keys(df) for name, df in splits.items()}
    assert not keys["train"] & keys["val"]
    assert not keys["train"] & keys["test"]
    assert not keys["val"] & keys["test"]


@needs_splits
def test_splits_roi_nhau_va_phu_du(splits):
    ids = [set(df["row_id"]) for df in splits.values()]
    assert not ids[0] & ids[1] and not ids[0] & ids[2] and not ids[1] & ids[2]
    labels = pd.read_parquet(config.INTERIM_DIR / "labels.parquet")
    assert ids[0] | ids[1] | ids[2] == set(range(len(labels)))


@needs_splits
def test_khong_ban_sao_vat_qua_split(splits):
    """Audit Phase A: bản ghi trùng (title+giá+group) không được nằm ở 2 split —
    ingest đã dedup nên khoá phải duy nhất trên toàn bộ 3 split."""
    keys = []
    for df in splits.values():
        keys.append(
            df["source"]
            + "|"
            + df["title"].astype(str).str.strip().str.lower()
            + "|"
            + df["price_usd"].astype(str)
            + "|"
            + df["group_id"].fillna("").astype(str)
        )
    all_keys = pd.concat(keys)
    assert not all_keys.duplicated().any()


@needs_splits
def test_ty_le_split_hop_ly(splits):
    total = sum(len(df) for df in splits.values())
    for name, frac in [("test", config.TEST_FRACTION), ("val", config.VAL_FRACTION)]:
        share = len(splits[name]) / total
        # group split không chia được chính xác tỷ lệ — chấp nhận ±5 điểm %
        assert abs(share - frac) < 0.05, f"{name}: {share:.3f} vs target {frac}"


@needs_splits
def test_moi_split_du_moi_nguon(splits):
    """Mọi nguồn có mặt ở cả 3 split — không nguồn nào lọt trọn vào 1 split."""
    for name, df in splits.items():
        assert set(df["source"].unique()) == set(config.RAW_SOURCES), name


# ---------- SimilarPriceEncoder — LOO không chứa self (§0.2) ----------


def _toy_similar():
    X = pd.DataFrame(
        {
            "source": ["a", "a", "a", "a", "b"],
            "category": ["x", "x", "x", "y", "z"],
        }
    )
    y = np.array([1.0, 2.0, 3.0, 10.0, 7.0])
    return X, y


def test_loo_khong_chua_chinh_record():
    X, y = _toy_similar()
    enc = SimilarPriceEncoder()
    out = enc.fit_transform(X, y)
    # nhóm a|x có y=[1,2,3]: LOO của từng record = mean 2 giá còn lại, KHÔNG phải mean cả nhóm (=2)
    np.testing.assert_allclose(out[:3, 0], [(2 + 3) / 2, (1 + 3) / 2, (1 + 2) / 2])
    assert not np.allclose(out[:3, 0], 2.0)


def test_transform_du_lieu_moi_dung_mean_train():
    X, y = _toy_similar()
    enc = SimilarPriceEncoder().fit(X, y)
    new = pd.DataFrame({"source": ["a", "a"], "category": ["x", "UNSEEN"]})
    out = enc.transform(new)
    np.testing.assert_allclose(out[0], [2.0, 0.0])  # mean train nhóm a|x
    # nhóm chưa thấy → fallback mean source a + cờ fallback
    np.testing.assert_allclose(out[1], [(1 + 2 + 3 + 10) / 4, 1.0])


def test_singleton_khong_lo_gia_tu_than():
    """Nhóm chỉ có 1 record: LOO không được trả về đúng giá của chính nó (leak)."""
    X, y = _toy_similar()
    enc = SimilarPriceEncoder()
    out = enc.fit_transform(X, y)
    # record 3 (a|y, y=10) và record 4 (b|z, y=7) là singleton trong nhóm
    assert out[3, 0] != 10.0 and out[3, 1] == 1.0
    assert out[4, 0] != 7.0 and out[4, 1] == 1.0
    # fallback của record 3 = LOO mức source a: (1+2+3)/3
    np.testing.assert_allclose(out[3, 0], 2.0)
