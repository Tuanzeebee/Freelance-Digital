"""Feature engineering — 2 chế độ schema (§4) + LOO encoder không rò rỉ (§0.2).

- `bootstrap_mode`: feature tồn tại trong data thật → train ngay trên proxy Fiverr/Upwork.
- `marketplace_mode`: + `file_size_kb`, `keyword_complexity_score` (chỉ FDASmart/synthetic;
  v2 chuẩn bị khung, CHƯA train bằng data thật).

Mọi thống kê (median imputation, OHE vocab, similar-price) fit CHỈ trên train qua
sklearn.Pipeline (§0 bug 2). `similar_assets_avg_price` là leave-one-out trên train:
record đang dự đoán KHÔNG bao giờ nằm trong trung bình của chính nó.
"""

import numpy as np
import pandas as pd
from sklearn.base import BaseEstimator, TransformerMixin
from sklearn.compose import ColumnTransformer
from sklearn.decomposition import TruncatedSVD
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.impute import SimpleImputer
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import FunctionTransformer, OneHotEncoder

from app.pricing import config

BOOTSTRAP_COLS = [
    "source",
    "category",
    "description_length",
    "seller_rating",
    "seller_reviews_count",
]
MARKETPLACE_EXTRA_COLS = ["file_size_kb", "keyword_complexity_score"]

# §4.3 — list từ khoá kỹ thuật TĨNH theo asset_type (deterministic, không embedding).
# Feature yếu, chấp nhận cho v1 marketplace; SHAP ≈ 0 ở benchmark → bỏ.
TECH_KEYWORDS = {
    "SOURCE_CODE": [
        "microservice", "kubernetes", "oauth", "payment", "realtime", "encryption",
        "blockchain", "api", "websocket", "docker", "smart contract", "ci/cd",
    ],
    "DESIGN": [
        "3d", "animation", "vector", "branding", "responsive", "figma",
        "prototype", "illustration", "ux", "typography",
    ],
    "MUSIC": [
        "mastering", "stems", "mixing", "royalty", "midi", "orchestral",
        "sound design", "loop", "bpm", "vocal",
    ],
    "MODEL_3D": [
        "rigging", "pbr", "lowpoly", "sculpt", "texture", "uv", "topology",
        "animation", "game-ready", "photorealistic",
    ],
}


def keyword_complexity_score(text: str, asset_type: str) -> float:
    """§4.3: score = clip(0.5*norm_len + 0.5*kw_ratio, 0, 1)."""
    tokens = str(text).lower().split()
    if not tokens:
        return 0.0
    norm_len = min(len(tokens) / 300, 1.0)
    joined = " ".join(tokens)
    n_kw = sum(joined.count(kw) for kw in TECH_KEYWORDS.get(asset_type, []))
    kw_ratio = n_kw / max(len(tokens), 1)
    return float(np.clip(0.5 * norm_len + 0.5 * kw_ratio, 0.0, 1.0))


class SimilarPriceEncoder(BaseEstimator, TransformerMixin):
    """`similar_assets_avg_price` không rò rỉ (§0.2).

    Giá trị = trung bình y (log1p giá VND) của các record CÙNG nhóm (source, category):
    - fit_transform (train): leave-one-out (sum − y_i)/(n − 1) — không chứa chính record.
      Nhóm chỉ có 1 record → fallback mức source (cũng loại self), rồi mức global.
    - transform (val/test/serving): trung bình TRAIN của nhóm (record mới không nằm
      trong train nên không có self); nhóm chưa từng thấy → fallback source → global.
    Cột 2 = cờ fallback (cold-start §8: thiếu prior → hạ confidence, nới range).
    """

    def _keys(self, X: pd.DataFrame) -> pd.Series:
        return X["source"].astype(str) + "|" + X["category"].astype(str)

    def _fit_stats(self, X: pd.DataFrame, y) -> pd.Series:
        y = np.asarray(y, dtype=float)
        keys = self._keys(X)
        df = pd.DataFrame({"k": keys.values, "s": X["source"].astype(str).values, "y": y})
        g = df.groupby("k")["y"]
        self.grp_sum_, self.grp_cnt_ = g.sum().to_dict(), g.count().to_dict()
        s = df.groupby("s")["y"]
        self.src_sum_, self.src_cnt_ = s.sum().to_dict(), s.count().to_dict()
        self.total_sum_, self.total_cnt_ = float(y.sum()), len(y)
        return keys

    def fit(self, X, y):
        self._fit_stats(X, y)
        return self

    def transform(self, X):
        out = np.empty((len(X), 2))
        for i, (k, s) in enumerate(zip(self._keys(X), X["source"].astype(str))):
            if self.grp_cnt_.get(k, 0) > 0:
                out[i] = self.grp_sum_[k] / self.grp_cnt_[k], 0.0
            elif self.src_cnt_.get(s, 0) > 0:
                out[i] = self.src_sum_[s] / self.src_cnt_[s], 1.0
            else:
                out[i] = self.total_sum_ / self.total_cnt_, 1.0
        return out

    def fit_transform(self, X, y):
        keys = self._fit_stats(X, y)
        y = np.asarray(y, dtype=float)
        out = np.empty((len(X), 2))
        for i, (k, s, yi) in enumerate(zip(keys, X["source"].astype(str), y)):
            if self.grp_cnt_[k] > 1:
                out[i] = (self.grp_sum_[k] - yi) / (self.grp_cnt_[k] - 1), 0.0
            elif self.src_cnt_[s] > 1:  # nhóm singleton → LOO mức source, vẫn loại self
                out[i] = (self.src_sum_[s] - yi) / (self.src_cnt_[s] - 1), 1.0
            elif self.total_cnt_ > 1:
                out[i] = (self.total_sum_ - yi) / (self.total_cnt_ - 1), 1.0
            else:
                out[i] = 0.0, 1.0
        return out

    def get_feature_names_out(self, input_features=None):
        return np.array(["similar_price_loo_log", "similar_price_fallback"])


class SchemaPrepare:
    """Bước chuẩn hoá đầu vào cho ColumnTransformer, khoá theo schema của mode:

    - Cột NGOÀI schema (title, price_vnd, group_id... của DataFrame train) bị BỎ —
      target/metadata không bao giờ lọt vào ma trận feature.
    - Cột thiếu (request cold-start) → NaN, imputer/XGBoost xử lý tiếp.
    - source thiếu → 'fdasmart'; category NaN → '__na__'.
    Tên cột output cố định theo schema → fit trên train nhiều cột vẫn transform được
    request ít cột. Là class module-level (không closure) để joblib pickle được.
    """

    def __init__(self, schema_cols: list[str]) -> None:
        self.ordered = sorted(schema_cols)

    def __call__(self, df: pd.DataFrame) -> pd.DataFrame:
        df = df.reindex(columns=self.ordered)
        df["source"] = df["source"].astype(object).fillna("fdasmart").astype(str)
        df["category"] = df["category"].astype(object).fillna("__na__").astype(str)
        if "subcategory" in self.ordered:
            df["subcategory"] = df["subcategory"].astype(object).fillna("__na__").astype(str)
        if "title" in self.ordered:
            df["title"] = df["title"].astype(object).fillna("").astype(str)
        return df

    def names(self, transformer, input_features):
        return np.asarray(self.ordered, dtype=object)


def _log1p():
    return FunctionTransformer(np.log1p, feature_names_out="one-to-one")


def build_feature_pipeline(
    mode: str = "bootstrap",
    include_similar: bool = True,
    include_title: bool = False,
    include_subcategory: bool = False,
) -> Pipeline:
    """Pipeline sklearn hoàn chỉnh: DataFrame schema chung → ma trận feature.

    Fit CHỈ trên train (median/vocab/similar-price đều học từ train); transform
    dùng được cho val/test/serving kể cả cold-start (không crash khi thiếu giá trị).
    `include_similar=False` dùng cho ablation §6.D (with/without similar_assets_avg_price).
    `include_title=True` (vòng cải thiện feature sau audit A): TF-IDF 1-2gram của title
    → TruncatedSVD 64 chiều — text là tín hiệu duy nhất phân biệt giá TRONG một category.
    `include_subcategory=True` (U3 v3, verdict KEEP duy nhất của FUA E0.5): OHE
    subcategory — nguồn thiếu (chỉ fiverr_offers có) → "__na__", không crash.
    Serve: FDASmart truyền description làm title; thiếu text → vector 0 (không crash).
    """
    if mode not in ("bootstrap", "marketplace"):
        raise ValueError(f"mode không hợp lệ: {mode}")

    transformers = [
        ("desc_len", _log1p(), ["description_length"]),
        ("rating", SimpleImputer(strategy="median", add_indicator=True), ["seller_rating"]),
        (
            "reviews",
            Pipeline([
                ("log", _log1p()),
                ("impute", SimpleImputer(strategy="median", add_indicator=True)),
            ]),
            ["seller_reviews_count"],
        ),
        ("similar", SimilarPriceEncoder(), ["source", "category"]),
        (
            "onehot",
            OneHotEncoder(
                handle_unknown="infrequent_if_exist", min_frequency=30, sparse_output=False
            ),
            ["source", "category"],
        ),
    ]
    if not include_similar:
        transformers = [t for t in transformers if t[0] != "similar"]

    schema_cols = list(BOOTSTRAP_COLS)
    if include_subcategory:
        transformers.append(
            (
                "subcat_onehot",
                OneHotEncoder(
                    handle_unknown="infrequent_if_exist", min_frequency=30, sparse_output=False
                ),
                ["subcategory"],
            )
        )
        schema_cols.append("subcategory")
    if include_title:
        transformers.append(
            (
                "title_tfidf",
                Pipeline([
                    (
                        "tfidf",
                        TfidfVectorizer(
                            lowercase=True, ngram_range=(1, 2), min_df=5, max_features=20_000
                        ),
                    ),
                    ("svd", TruncatedSVD(n_components=64, random_state=config.SEED)),
                ]),
                "title",  # selector chuỗi đơn → TfidfVectorizer nhận Series 1D
            )
        )
        schema_cols.append("title")
    if mode == "marketplace":
        transformers += [
            ("file_size", _log1p(), ["file_size_kb"]),
            ("keyword", "passthrough", ["keyword_complexity_score"]),
        ]
        schema_cols += MARKETPLACE_EXTRA_COLS

    prepare = SchemaPrepare(schema_cols)
    return Pipeline([
        ("prepare", FunctionTransformer(prepare, feature_names_out=prepare.names)),
        ("features", ColumnTransformer(transformers)),
    ])
