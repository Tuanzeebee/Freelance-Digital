"""Build job_estimate_tables.json (ADR-013) from real hourly contracts.

    python -m app.pricing.src.job_budget.build     # from services/ai-service

Effort label: total_hours of ended hourly contracts. Train = contracts started before
2024, holdout = started in 2024 (later, out of time). Decision rule fixed in the S1
spec before looking at numbers: a finer grouping is served only if the served path's
holdout MedAE beats the base grouping by >= 10%; the finest one that passes wins.
The served table is refit on all rows. The calendar-duration table the spec also
gated was dropped after the build (dba95b8): its label is contract lifetime, not
time to finish the work (ADR-013).
"""

from __future__ import annotations

import datetime as dt
import json
import re

import numpy as np
import pandas as pd

from app.pricing import config
from app.pricing.job_budget import SERVICES, TABLES_PATH, JobEstimator, service_of

RAW = config.DATA_DIR.joinpath(*config.RAW_SOURCES["contracts"])
MIN_GROUP = 30
LIFT_TO_SERVE = 0.10
MIN_HOURS = 0.5
FIRST_DAY, SPLIT_DAY, LAST_DAY = (pd.Timestamp(d) for d in ("2007-01-01", "2024-01-01", "2025-01-01"))

_BLOCKCHAIN = r"blockchain|nft|crypto|solidity|smart contract|web3|ethereum|defi"
_MUSIC = r"music|audio|song|mixing|mastering|voice over|podcast"
# First match wins, most specific first (ADR-009, unchanged).
KEYWORD_CATEGORY = [
    ("blockchain", _BLOCKCHAIN),
    ("music", _MUSIC),
    ("design", r"graphic design|logo|ui/ux|ux/ui|figma|illustrat|photoshop|brand"),
    ("programming", r"web development|javascript|python|react|php|wordpress|mobile app|flutter|software"),
    ("writing", r"writing|copywriting|article|blog|content writing|proofread"),
    ("marketing", r"marketing|seo|social media|lead generation|advertising|\bads\b"),
]


def category_from_text(text: str) -> str | None:
    for cat, pattern in KEYWORD_CATEGORY:
        if re.search(pattern, text, re.I):
            return cat
    return None


def category_of(title: str) -> str | None:
    """category_from_text, else the category of the first service keyword that matches."""
    return category_from_text(title) or next((c for c in SERVICES if service_of(c, title)), None)


def load_contracts(path=RAW) -> pd.DataFrame:
    c = pd.read_csv(path, usecols=["job_title", "start_date", "end_date", "total_hours", "hourly_rate"], low_memory=False)
    start = pd.to_datetime(c["start_date"], errors="coerce", format="mixed")
    end = pd.to_datetime(c["end_date"], errors="coerce", format="mixed")
    hours = pd.to_numeric(c["total_hours"], errors="coerce")
    keep = (
        pd.to_numeric(c["hourly_rate"], errors="coerce").notna()
        & (hours >= MIN_HOURS)
        & (start >= FIRST_DAY) & (start < LAST_DAY)
        & (end >= start)
    )
    title = c.loc[keep, "job_title"].fillna("").astype(str)
    df = pd.DataFrame({
        "title": title.to_numpy(),
        "category": [category_of(t) for t in title],
        "start": start[keep].to_numpy(),
        "hours": hours[keep].to_numpy(),
    })
    df = df.dropna(subset=["category"]).reset_index(drop=True)
    df["service"] = [service_of(c, t) for c, t in zip(df["category"], df["title"])]
    return df


def _row(s: pd.Series) -> list[float]:
    return [round(float(s.quantile(q)), 2) for q in (0.25, 0.5, 0.75)] + [int(len(s))]


def _groups(values: pd.Series, keys: pd.Series) -> dict:
    return {k: _row(g) for k, g in values.groupby(keys) if len(g) >= MIN_GROUP}


def fit_effort(df: pd.DataFrame) -> dict:
    """Hours rows at each granularity, groups with >= MIN_GROUP contracts only."""
    has = df["service"].notna()
    return {
        "global": _row(df["hours"]),
        "category": _groups(df["hours"], df["category"]),
        "category_service": _groups(df["hours"][has], (df["category"] + "|" + df["service"])[has]),
    }


def choose_serving(medae: dict[str, float], base: str, finer: list[str], lift: float = LIFT_TO_SERVE) -> str:
    """The finest grouping in ``finer`` (coarse to fine) whose MedAE beats ``base`` by >= lift."""
    serving = base
    for g in finer:
        if 1 - medae[g] / medae[base] >= lift - 1e-9:
            serving = g
    return serving


def evaluate_effort(est: JobEstimator, test: pd.DataFrame) -> dict:
    """Holdout hours of the served path itself (fallbacks included)."""
    rows = np.array([est.effort_row(c, s)[1][:3] for c, s in zip(test["category"], test["service"])])
    y = test["hours"].to_numpy()
    err = np.abs(y - rows[:, 1])
    return {
        "n": int(len(y)),
        "medae_hours": float(np.median(err)),
        "mae_hours": float(err.mean()),
        "coverage_p25_p75": float(((y >= rows[:, 0]) & (y <= rows[:, 2])).mean()),
    }


def main() -> None:
    df = load_contracts()
    train, test = df[df["start"] < SPLIT_DAY], df[df["start"] >= SPLIT_DAY]
    cap = float(train["hours"].quantile(config.PRICE_UPPER_Q))
    train, test = train[train["hours"] <= cap], test[test["hours"] <= cap]

    levels = fit_effort(train)
    effort = {g: evaluate_effort(JobEstimator({"effort": {"serving": g, "levels": levels}}, {}), test)
              for g in ("category", "category_service")}
    for m in effort.values():
        m["medae_lift_vs_category"] = 1 - m["medae_hours"] / effort["category"]["medae_hours"]
    serving = choose_serving({g: m["medae_hours"] for g, m in effort.items()}, "category", ["category_service"])

    all_rows = pd.concat([train, test], ignore_index=True)
    out = {
        "version": 1,
        "source": "Freelance Contracts (asaniczka, Kaggle): ended hourly contracts 2007-2024",
        "min_group": MIN_GROUP,
        "effort": {"serving": serving, "unit": "hours", "levels": fit_effort(all_rows)},
        "built_at": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
        "rows": {"train": int(len(train)), "holdout_2024": int(len(test)), "cap_hours": cap},
        "decision_rule": f"serve the finest grouping whose holdout MedAE beats the category median by >= {LIFT_TO_SERVE:.0%}",
        "holdout_2024": {"effort": effort},
    }
    with open(TABLES_PATH, "w", encoding="utf-8", newline="") as f:
        f.write(json.dumps(out, ensure_ascii=False, indent=1) + "\n")
    print(json.dumps({k: out[k] for k in ("rows", "holdout_2024")} | {"serving": serving}, indent=1))


if __name__ == "__main__":
    main()
