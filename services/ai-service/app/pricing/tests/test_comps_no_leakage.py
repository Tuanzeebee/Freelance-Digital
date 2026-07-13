"""U1 (v3 §3): CompsEncoder không rò rỉ — LOO trên train, val/test chỉ query index train."""

import numpy as np
import pandas as pd

from app.pricing.src.features.comps import FEATURE_NAMES, CompsEncoder


def _train_df(titles: list[str]) -> pd.DataFrame:
    return pd.DataFrame({"title": titles})


def test_loo_excludes_self_exactly():
    """Mọi title giống hệt nhau → comps của row i = ĐÚNG các row khác.

    Với k = n−1, comps_median của row i phải bằng median(y \\ y_i) — tính tay được.
    Nếu self lọt vào comps thì median sẽ chứa y_i và lệch khỏi kỳ vọng.
    """
    n = 6
    x = _train_df(["logo design in vector style"] * n)
    y = np.arange(n, dtype=float)  # 0..5, mỗi row một giá khác nhau

    enc = CompsEncoder(n_neighbors=n - 1)
    feats = enc.fit_transform(x, y)

    for i in range(n):
        expected = np.median(np.delete(y, i))
        assert feats[i, 0] == expected, f"row {i}: comps chứa chính nó"


def test_loo_extreme_outlier_does_not_see_itself():
    """Row giá cực đại: nếu LOO đúng thì comps_p75 của nó KHÔNG thể chạm giá của nó."""
    n = 8
    x = _train_df(["mixing and mastering for your song"] * n)
    y = np.array([10.0] * (n - 1) + [10_000.0])

    feats = CompsEncoder(n_neighbors=n - 1).fit_transform(x, y)
    assert feats[n - 1, 0] == 10.0  # median các row khác
    assert feats[n - 1, 2] == 10.0  # p75 các row khác — không dính 10.000 của chính nó


def test_transform_queries_train_index_only():
    """Val chỉ được query vào index train: n index = n train, feature suy từ y train."""
    x_tr = _train_df(
        ["python api backend service", "python api backend service fast",
         "react landing page", "react landing page responsive"]
    )
    y_tr = np.array([1.0, 2.0, 3.0, 4.0])
    enc = CompsEncoder(n_neighbors=2).fit(x_tr, y_tr)

    assert enc.n_train_ == len(x_tr)
    x_va = _train_df(["python api backend"])
    feats = enc.transform(x_va)
    # comps của val row là 2 láng giềng python trong TRAIN → median ∈ [1, 2]
    assert 1.0 <= feats[0, 0] <= 2.0
    # giá trị val (không hề đưa vào) không thể xuất hiện trong feature
    assert feats.shape == (1, len(FEATURE_NAMES))


def test_deterministic_same_seed():
    """2 lần fit cùng data (SVD seed cố định từ config) → feature giống hệt."""
    rng = np.random.default_rng(0)
    titles = [f"design logo brand {i % 7} minimal vector" for i in range(40)]
    x = _train_df(titles)
    y = rng.uniform(10, 20, size=40)

    f1 = CompsEncoder(n_neighbors=5).fit_transform(x, y)
    f2 = CompsEncoder(n_neighbors=5).fit_transform(x, y)
    np.testing.assert_array_equal(f1, f2)


def test_coldstart_empty_text_no_crash():
    """Text rỗng/lạ (cold-start §8): không crash, n_comps_close thấp → hạ confidence."""
    x_tr = _train_df(["wordpress website design"] * 10)
    y_tr = np.linspace(1, 10, 10)
    enc = CompsEncoder(n_neighbors=3).fit(x_tr, y_tr)

    feats = enc.transform(_train_df([""]))
    assert feats.shape == (1, len(FEATURE_NAMES))
    assert np.all(np.isfinite(feats))
    n_close = feats[0, FEATURE_NAMES.index("n_comps_close")]
    assert n_close == 0.0  # không comp nào "gần" một text rỗng
