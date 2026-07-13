"""U2b (v3 §3 + v3.1 §C): effort model fit trên nhãn thật, skip có log khi thiếu cột."""

import numpy as np
import pandas as pd

from app.pricing.src.models.effort_model import (
    DURATION_ORDER,
    EffortModel,
    normalize_title,
)


def _effort_df(n_dur: int = 120, n_hours: int = 120) -> pd.DataFrame:
    """Effort labels tổng hợp cho test: nhãn duration có cấu trúc học được từ text."""
    rng = np.random.default_rng(0)
    durations = list(DURATION_ORDER.keys())
    rows = []
    for i in range(n_dur):
        d = durations[i % 4]
        rows.append(
            {
                "source": "upwork_hashiromer",
                "title": f"{'long term ' if 'month' in d and '6' in d else ''}project task {i}",
                "duration": d,
                "engagement": None,
                "total_hours": np.nan,
                "total_paid": np.nan,
                "hourly_rate": np.nan,
            }
        )
    for i in range(n_hours):
        h = float(rng.uniform(1, 500))
        rows.append(
            {
                "source": "contracts",
                "title": f"hourly contract work item {i}",
                "duration": None,
                "engagement": None,
                "total_hours": h,
                "total_paid": h * 20.0,
                "hourly_rate": 20.0,
            }
        )
    return pd.DataFrame(rows)


def test_fit_predict_both_tiers():
    em = EffortModel().fit(_effort_df())
    assert em.duration_model_ is not None
    assert em.hours_model_ is not None

    pred = em.predict(pd.DataFrame({"title": ["build a web scraper", "long term project"]}))
    assert list(pred.columns) == em.feature_names_
    assert np.isfinite(pred.to_numpy()).all()


def test_skip_with_log_when_columns_missing():
    """§C.4: cột nhãn không tồn tại → skip tầng đó, có log, không bịa."""
    df = _effort_df().drop(columns=["duration", "total_hours"])
    em = EffortModel().fit(df)
    assert em.duration_model_ is None
    assert em.hours_model_ is None
    assert "duration_skipped" in em.fit_log_
    assert "hours_skipped" in em.fit_log_

    pred = em.predict(pd.DataFrame({"title": ["anything"]}))
    assert pred.isna().all().all()  # không model nào → NaN, không crash


def test_skip_when_too_few_labels():
    em = EffortModel().fit(_effort_df(n_dur=10, n_hours=10))
    assert em.duration_model_ is None
    assert em.hours_model_ is None


def test_exclude_titles_removes_overlap():
    """§C.2: row effort trùng title với price-val/test bị loại khỏi tập fit."""
    df = _effort_df()
    excluded = set(normalize_title(df["title"].head(30)))
    em = EffortModel().fit(df, exclude_titles=excluded)
    assert em.fit_log_["rows_excluded_overlap_price_eval"] == 30


def test_predict_uses_description_if_present():
    em = EffortModel().fit(_effort_df())
    a = em.predict(pd.DataFrame({"title": ["task"]}))
    b = em.predict(pd.DataFrame({"title": ["task"], "description": ["long term project"]}))
    # description tham gia vào text → dự đoán phải khác khi mô tả khác
    assert not np.allclose(a.to_numpy(), b.to_numpy())
