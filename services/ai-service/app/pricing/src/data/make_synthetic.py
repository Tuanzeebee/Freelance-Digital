"""Sinh 2.000 record synthetic theo schema Prova (§3.2) — CHỈ demo/smoke-test.

⚠️ CẤM dùng trong bảng metric chính (§0.3): giá sinh từ công thức bên dưới nên model
học lại được nó — R² cao trên synthetic là đánh giá vòng tròn, vô nghĩa.
Chỉ dùng cho: smoke-test pipeline marketplace_mode, test API, demo cold-start (notebook 03).

Công thức giá (công khai, seed cố định = config.SEED):
    price_vnd = BASE[asset_type]
                × (1 + 0.8 · keyword_complexity_score)          # nội dung kỹ thuật đắt hơn
                × (1 + 0.15 · log1p(file_size_kb) / 10)         # file lớn nhích nhẹ
                × (0.7 + 0.3 · seller_rating / 5)               # seller uy tín bán đắt hơn
                × (1 + 0.1 · log1p(seller_total_sales) / 8)     # lịch sử bán hàng
                × exp(N(0, 0.35))                               # nhiễu lognormal

Chạy: python -m app.pricing.src.data.make_synthetic  → data/interim/synthetic.parquet
"""

import numpy as np
import pandas as pd

from app.pricing import config
from app.pricing.src.features.build_features import (
    TECH_KEYWORDS,
    keyword_complexity_score,
)

N_RECORDS = 2_000

BASE_PRICE_VND = {
    "SOURCE_CODE": 2_500_000,
    "DESIGN": 1_200_000,
    "MUSIC": 900_000,
    "MODEL_3D": 1_800_000,
}

_FILLER = ["asset", "chất", "lượng", "cao", "giao", "ngay", "hỗ", "trợ", "chỉnh", "sửa", "bàn", "giao", "đầy", "đủ"]


def _fake_description(rng: np.random.Generator, asset_type: str) -> str:
    """Mô tả giả: trộn filler + từ khoá kỹ thuật của asset_type với mật độ ngẫu nhiên."""
    n_tokens = int(rng.integers(20, 300))
    kw_share = float(rng.uniform(0, 0.25))
    kws = TECH_KEYWORDS[asset_type]
    tokens = [
        str(rng.choice(kws)) if rng.random() < kw_share else str(rng.choice(_FILLER))
        for _ in range(n_tokens)
    ]
    return " ".join(tokens)


def make_synthetic(n: int = N_RECORDS, seed: int = config.SEED) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    asset_type = rng.choice(config.ASSET_TYPES, size=n)
    descriptions = [_fake_description(rng, a) for a in asset_type]
    kw_score = np.array(
        [keyword_complexity_score(d, a) for d, a in zip(descriptions, asset_type)]
    )
    file_size_kb = np.round(rng.lognormal(mean=6.0, sigma=1.5, size=n), 1)
    seller_rating = np.clip(rng.normal(4.6, 0.35, size=n), 1.0, 5.0).round(1)
    seller_total_sales = rng.negative_binomial(1, 0.02, size=n)

    base = np.vectorize(BASE_PRICE_VND.get)(asset_type).astype(float)
    price_vnd = (
        base
        * (1 + 0.8 * kw_score)
        * (1 + 0.15 * np.log1p(file_size_kb) / 10)
        * (0.7 + 0.3 * seller_rating / 5)
        * (1 + 0.1 * np.log1p(seller_total_sales) / 8)
        * np.exp(rng.normal(0, 0.35, size=n))
    ).round(-3)

    return pd.DataFrame(
        {
            "source": "synthetic",
            "category": asset_type,  # schema chung: category = asset_type
            "asset_type": asset_type,
            "title": [d[:60] for d in descriptions],
            "description_length": [len(d) for d in descriptions],
            "file_size_kb": file_size_kb,
            "seller_rating": seller_rating,
            "seller_reviews_count": seller_total_sales,  # alias schema chung
            "seller_total_sales": seller_total_sales,
            "keyword_complexity_score": kw_score.round(4),
            "price_vnd": price_vnd,
        }
    )


def main() -> None:
    df = make_synthetic()
    config.INTERIM_DIR.mkdir(parents=True, exist_ok=True)
    out = config.INTERIM_DIR / "synthetic.parquet"
    df.to_parquet(out, index=False)
    print(f"Sinh {len(df)} record synthetic (seed={config.SEED}) → {out}")
    print(df.groupby("asset_type")["price_vnd"].median().round(0).to_string())


if __name__ == "__main__":
    main()
