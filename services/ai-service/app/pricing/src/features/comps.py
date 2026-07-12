"""U1 — Comps ngữ nghĩa (v3 §3): thay `similar_assets_avg_price` (trung bình theo
category = baseline viết cách khác) bằng k-NN trên nội dung mô tả.

Định nghĩa mới của "asset tương tự": KHÔNG phải *cùng category* mà là *mô tả giống
nhau nhất* — TF-IDF(text) → TruncatedSVD → cosine k-NN. Offline, deterministic,
tái lập được (CẤM embedding API online trong đường benchmark, v3 §6).

No-leakage (v3 §3 U1):
- Index k-NN fit CHỈ trên train (fit nhận cả y = log1p giá VND của train).
- fit_transform (train): leave-one-out — query k+1 láng giềng rồi loại chính nó
  theo vị trí trong index, KHÔNG bao giờ dùng giá của chính record.
- transform (val/test/serving): chỉ query vào index train.

Cold-start: text rỗng/lạ → ít comps gần → `n_comps_close` thấp → service hạ
confidence + nới range (khớp §8 v2). Kiểm bằng tests/test_comps_no_leakage.py.
"""

import numpy as np
import pandas as pd
from sklearn.base import BaseEstimator, TransformerMixin
from sklearn.decomposition import TruncatedSVD
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.neighbors import NearestNeighbors
from sklearn.pipeline import Pipeline

from app.pricing import config

# Láng giềng có cosine similarity > ngưỡng này mới tính là "comp gần" (n_comps_close).
CLOSE_SIMILARITY = 0.5

FEATURE_NAMES = [
    "comps_median_price",  # median log1p(VND) của k comps
    "comps_p25",
    "comps_p75",
    "comps_mean_distance",  # cosine distance trung bình tới k comps (0 = trùng khớp)
    "n_comps_close",  # số comps similarity > CLOSE_SIMILARITY
]


def combine_text(X: pd.DataFrame) -> pd.Series:
    """title + description làm một chuỗi; nguồn không có description (Fiverr) → title.

    pandas 3: astype(str) giữ NaN → phải fillna trước.
    """
    text = X["title"].fillna("").astype(str)
    if "description" in X.columns:
        text = text + " " + X["description"].fillna("").astype(str)
    return text.str.strip()


class CompsEncoder(BaseEstimator, TransformerMixin):
    """Sinh 5 feature comps từ k-NN nội dung, không rò rỉ giá của chính record."""

    def __init__(
        self,
        n_neighbors: int = 10,
        svd_components: int = 256,
        min_df: int = 2,
    ) -> None:
        self.n_neighbors = n_neighbors
        self.svd_components = svd_components
        self.min_df = min_df

    def fit(self, X: pd.DataFrame, y) -> "CompsEncoder":
        """X: DataFrame train (cần cột title, tuỳ chọn description); y: log1p giá VND."""
        text = combine_text(X)
        tfidf = TfidfVectorizer(lowercase=True, ngram_range=(1, 2), min_df=self.min_df)
        mat = tfidf.fit_transform(text)
        # SVD cần n_components ≤ min(n_docs − 1, vocab) — hạ tự động cho dataset nhỏ/test.
        n_comp = min(self.svd_components, max(1, mat.shape[0] - 1), mat.shape[1])
        svd = TruncatedSVD(n_components=n_comp, random_state=config.SEED)
        vec = svd.fit_transform(mat)
        # các step đã fit — Pipeline chỉ dùng để .transform() sau này
        self.encoder_ = Pipeline([("tfidf", tfidf), ("svd", svd)])
        self.nn_ = NearestNeighbors(metric="cosine").fit(vec)
        self.train_y_ = np.asarray(y, dtype=float)
        self.n_train_ = len(text)
        return self

    def _features_from_neighbors(self, dist: np.ndarray, idx: np.ndarray) -> np.ndarray:
        y_nb = self.train_y_[idx]  # (n, k)
        sim = 1.0 - dist
        return np.column_stack([
            np.median(y_nb, axis=1),
            np.percentile(y_nb, 25, axis=1),
            np.percentile(y_nb, 75, axis=1),
            dist.mean(axis=1),
            (sim > CLOSE_SIMILARITY).sum(axis=1).astype(float),
        ])

    def transform(self, X: pd.DataFrame) -> np.ndarray:
        """val/test/serving: chỉ query vào index TRAIN (record mới không có trong đó)."""
        k = min(self.n_neighbors, self.n_train_)
        vec = self.encoder_.transform(combine_text(X))
        dist, idx = self.nn_.kneighbors(vec, n_neighbors=k)
        return self._features_from_neighbors(dist, idx)

    def fit_transform(self, X: pd.DataFrame, y) -> np.ndarray:
        """Train: leave-one-out — query k+1 rồi loại chính record theo vị trí index."""
        self.fit(X, y)
        k = min(self.n_neighbors, self.n_train_ - 1)
        vec = self.encoder_.transform(combine_text(X))
        dist, idx = self.nn_.kneighbors(vec, n_neighbors=k + 1)

        self_pos = np.arange(len(X))[:, None]
        keep = idx != self_pos  # loại chính nó (theo vị trí, không theo distance)
        # Row có text trùng hệt row khác: self có thể không nằm trong k+1 láng giềng
        # trả về → bỏ láng giềng xa nhất để mọi row đều còn đúng k comps.
        overfull = keep.sum(axis=1) > k
        if overfull.any():
            keep[overfull, -1] = False

        dist_k = dist[keep].reshape(len(X), k)
        idx_k = idx[keep].reshape(len(X), k)
        return self._features_from_neighbors(dist_k, idx_k)

    def get_feature_names_out(self, input_features=None):
        return np.array(FEATURE_NAMES)
