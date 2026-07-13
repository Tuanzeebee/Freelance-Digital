"""U2b — Effort model 2 tầng: text → effort, nhãn THẬT (v3 §3, sửa lỗi theo v3.1 §C).

Nhãn (đã verify 2026-07-12 — Upwork 2024 KHÔNG có duration/workload như v3 §1 giả định):
- `duration` hashiromer-2023 (4 lớp thứ tự: "Less than 1 month" … "More than 6 months")
  → regression trên thang thứ tự 0..3 (Ridge trên TF-IDF).
- `total_hours` contracts (CHỈ hợp đồng hourly — các row này bị LOẠI khỏi price label
  nên không giao với benchmark giá) → regression log1p(hours).

Luật chống rò rỉ (v3.1 §C — bắt buộc, kiểm bằng tests/test_no_actual_effort_leak.py):
1. `duration`/`hours`/`total_paid` CHỈ là TARGET của effort model, KHÔNG BAO GIỜ là
   feature của model giá. Model giá chỉ thấy `predicted_effort_*`.
2. Effort model fit trên phần effort-label KHÔNG giao với val/test của model giá:
   fit() nhận `exclude_titles` = title (chuẩn hoá) của price-val/test — mọi row effort
   trùng title bị loại khỏi tập fit.
3. Thiếu cột nhãn trong data → skip tầng đó CÓ LOG, không bịa (§C.4).
"""

import numpy as np
import pandas as pd
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import Ridge
from sklearn.pipeline import Pipeline

from app.pricing import config

FEATURE_NAMES = ["predicted_effort_duration", "predicted_effort_loghours"]

# Thang thứ tự của nhãn duration hashiromer (giá trị thật trong data, đã verify).
DURATION_ORDER = {
    "Less than 1 month": 0.0,
    "1 to 3 months": 1.0,
    "3 to 6 months": 2.0,
    "More than 6 months": 3.0,
}

# Contracts có 557K nhãn hours — cap lại cho thời gian fit hợp lý, chọn theo seed.
MAX_HOURS_ROWS = 150_000


def normalize_title(s: pd.Series) -> pd.Series:
    """Khoá so trùng title giữa effort-labels và price-splits (chống rò rỉ §C.2)."""
    return (
        s.fillna("")
        .astype(str)
        .str.lower()
        .str.replace(r"[^a-z0-9 ]", " ", regex=True)
        .str.split()
        .str.join(" ")
    )


def _text_regressor() -> Pipeline:
    return Pipeline([
        (
            "tfidf",
            TfidfVectorizer(lowercase=True, ngram_range=(1, 2), min_df=3, max_features=50_000),
        ),
        ("ridge", Ridge(alpha=1.0, solver="sparse_cg", random_state=config.SEED)),
    ])


class EffortModel:
    """2 model phụ text→effort; predict trả feature `predicted_effort_*` cho model giá."""

    def __init__(self) -> None:
        self.duration_model_: Pipeline | None = None
        self.hours_model_: Pipeline | None = None
        self.fit_log_: dict = {}

    # feature_names_ để test §C.3 assert nhãn thật không lọt vào feature model giá
    @property
    def feature_names_(self) -> list[str]:
        return list(FEATURE_NAMES)

    def fit(self, effort: pd.DataFrame, exclude_titles: set[str] | None = None) -> "EffortModel":
        """effort: effort_labels.parquet; exclude_titles: title chuẩn hoá của price-val/test."""
        exclude_titles = exclude_titles or set()
        norm = normalize_title(effort["title"])
        usable = effort[~norm.isin(exclude_titles)]
        self.fit_log_ = {
            "rows_total": len(effort),
            "rows_excluded_overlap_price_eval": int(len(effort) - len(usable)),
        }

        if "duration" in usable.columns:
            dur = usable[usable["duration"].notna()]
            y = dur["duration"].map(DURATION_ORDER)
            dur = dur[y.notna()]
            y = y.dropna()
            if len(dur) >= 100:
                self.duration_model_ = _text_regressor().fit(
                    dur["title"].fillna("").astype(str), y
                )
                self.fit_log_["duration_rows_fit"] = len(dur)
            else:
                self.fit_log_["duration_skipped"] = f"chỉ {len(dur)} nhãn (<100) — skip"
        else:
            self.fit_log_["duration_skipped"] = "cột duration không tồn tại — skip (§C.4)"

        if "total_hours" in usable.columns:
            hrs = usable[usable["total_hours"].notna() & (usable["total_hours"] > 0)]
            if len(hrs) >= 100:
                if len(hrs) > MAX_HOURS_ROWS:
                    hrs = hrs.sample(MAX_HOURS_ROWS, random_state=config.SEED)
                self.hours_model_ = _text_regressor().fit(
                    hrs["title"].fillna("").astype(str),
                    np.log1p(hrs["total_hours"].astype(float)),
                )
                self.fit_log_["hours_rows_fit"] = len(hrs)
            else:
                self.fit_log_["hours_skipped"] = f"chỉ {len(hrs)} nhãn (<100) — skip"
        else:
            self.fit_log_["hours_skipped"] = "cột total_hours không tồn tại — skip (§C.4)"

        if self.duration_model_ is None and self.hours_model_ is None:
            print(f"[effort_model] KHÔNG fit được tầng nào — bỏ U2b: {self.fit_log_}")
        return self

    def predict(self, df: pd.DataFrame) -> pd.DataFrame:
        """df cần cột `title` (+ `description` nếu có). Tầng bị skip → cột NaN."""
        text = df["title"].fillna("").astype(str)
        if "description" in df.columns:
            text = (text + " " + df["description"].fillna("").astype(str)).str.strip()

        out = pd.DataFrame(index=df.index, columns=FEATURE_NAMES, dtype=float)
        if self.duration_model_ is not None:
            out["predicted_effort_duration"] = self.duration_model_.predict(text)
        if self.hours_model_ is not None:
            out["predicted_effort_loghours"] = self.hours_model_.predict(text)
        return out


def load_effort_labels() -> pd.DataFrame:
    """Đọc effort_labels.parquet (sinh bởi ingest.py). Không có file → lỗi rõ ràng."""
    path = config.INTERIM_DIR / "effort_labels.parquet"
    if not path.exists():
        raise FileNotFoundError(
            f"{path} chưa tồn tại — chạy `python -m app.pricing.src.data.ingest` trước"
        )
    return pd.read_parquet(path)
