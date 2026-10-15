"""Build job_budget_quantiles.json (ADR-009) from the Upwork hashiromer job posts.

    python -m app.pricing.src.job_budget.build     # from services/ai-service

Labels: the FIXED budget a client posted. Train = the 2023 files (Upwork's own
category/service labels), holdout = the 2025 file (later, out of time; no
category column, so it is mapped from skills + title keywords).
Decision rule fixed before looking at numbers (Module 2 §6.D): a finer grouping
is served only if its holdout MedAE beats the category median by >= 10%;
otherwise the category median is served. The served table is refit on all rows.
"""

from __future__ import annotations

import datetime as dt
import glob
import json
import re

import numpy as np
import pandas as pd

from app.pricing import config
from app.pricing.job_budget import ARTIFACT_PATH, JobBudgetTable

RAW_DIR = config.DATA_DIR / config.RAW_SOURCES["upwork_hashiromer"][0]
MIN_GROUP = 30
MIN_USD = 5.0
LIFT_TO_SERVE = 0.10
GRANULARITIES = ("category", "category_level", "category_level_duration")
# Too few blockchain posts anywhere (~17) to have their own row: priced as programming.
CATEGORY_FALLBACK = {"blockchain": "programming"}

UPWORK_DURATION = {
    "Less than 1 month": "lt_1m",
    "1 to 3 months": "1_3m",
    "3 to 6 months": "3_6m",
    "More than 6 months": "6m_plus",
}
UPWORK_TIER = {
    "Entry level": "beginner", "EntryLevel": "beginner",
    "Intermediate": "intermediate", "IntermediateLevel": "intermediate",
    "Expert": "expert", "ExpertLevel": "expert",
}
UPWORK_CATEGORY = {
    "Web, Mobile & Software Dev": "programming",
    "Design & Creative": "design",
    "Writing": "writing",
    "Sales & Marketing": "marketing",
}
_BLOCKCHAIN = r"blockchain|nft|crypto|solidity|smart contract|web3|ethereum|defi"
_MUSIC = r"music|audio|song|mixing|mastering|voice over|podcast"
# 2025 rows: first match wins, most specific first.
KEYWORD_CATEGORY = [
    ("blockchain", _BLOCKCHAIN),
    ("music", _MUSIC),
    ("design", r"graphic design|logo|ui/ux|ux/ui|figma|illustrat|photoshop|brand"),
    ("programming", r"web development|javascript|python|react|php|wordpress|mobile app|flutter|software"),
    ("writing", r"writing|copywriting|article|blog|content writing|proofread"),
    ("marketing", r"marketing|seo|social media|lead generation|advertising|\bads\b"),
]


def category_2023(category: str | float, service: str | float) -> str | None:
    service = service if isinstance(service, str) else ""
    if re.search(_BLOCKCHAIN, service, re.I):
        return "blockchain"
    if re.search(_MUSIC, service, re.I):
        return "music"
    return UPWORK_CATEGORY.get(category) if isinstance(category, str) else None


def category_from_text(text: str) -> str | None:
    for cat, pattern in KEYWORD_CATEGORY:
        if re.search(pattern, text, re.I):
            return cat
    return None


def load_2023() -> pd.DataFrame:
    frames = [pd.read_csv(f, low_memory=False) for f in sorted(glob.glob(str(RAW_DIR / "1_*.csv")))]
    df = pd.concat(frames, ignore_index=True)
    df = df[df["type"] == "fixed_budget"].drop_duplicates("uid")
    return pd.DataFrame({
        "category": [category_2023(c, s) for c, s in zip(df["occupations_category_pref_label"], df["occupations_oservice_pref_label"])],
        "level": df["tier"].map(UPWORK_TIER),
        "bucket": df["duration"].map(UPWORK_DURATION),
        "usd": pd.to_numeric(df["amount_amount"], errors="coerce"),
    })


def load_2025() -> pd.DataFrame:
    df = pd.read_csv(RAW_DIR / "upwork_jobs_6_2025.csv", low_memory=False)
    df = df[df["job_type"] == "FIXED"].drop_duplicates("id")
    text = df["skills"].fillna("") + " " + df["title"].fillna("")
    return pd.DataFrame({
        "category": [category_from_text(t) for t in text],
        "level": df["job_contractor_tier"].map(UPWORK_TIER),
        "bucket": df["job_engagement_duration"].map(UPWORK_DURATION),
        "usd": pd.to_numeric(df["job_fixed_price"], errors="coerce"),
    })


def clean(df: pd.DataFrame, cap_usd: float) -> pd.DataFrame:
    df = df.dropna(subset=["category", "usd"])
    return df[(df["usd"] >= MIN_USD) & (df["usd"] <= cap_usd)].reset_index(drop=True)


def _row(s: pd.Series) -> list[float]:
    return [float(s.quantile(0.25)), float(s.quantile(0.5)), float(s.quantile(0.75)), int(len(s))]


def fit_levels(df: pd.DataFrame, min_group: int = MIN_GROUP) -> dict:
    """{granularity: {key: [p25, p50, p75, n]}} for groups with >= min_group jobs."""
    levels: dict = {"global": _row(df["usd"])}
    keys = {
        "category": df["category"],
        "category_level": df["category"] + "|" + df["level"].fillna("?"),
        "category_level_duration": df["category"] + "|" + df["level"].fillna("?") + "|" + df["bucket"].fillna("?"),
    }
    for granularity, key in keys.items():
        levels[granularity] = {
            k: _row(g) for k, g in df["usd"].groupby(key) if len(g) >= min_group and "?" not in k.split("|")
        }
    return levels


def artifact(levels: dict, serving: str, **extra) -> dict:
    return {
        "version": 1,
        "source": "Upwork job posts (hashiromer 2023 + 2025), fixed budgets only",
        "exchange_rate": config.USD_TO_VND,
        "exchange_rate_date": config.EXCHANGE_RATE_DATE,
        "min_group": MIN_GROUP,
        "serving": serving,
        "category_fallback": CATEGORY_FALLBACK,
        "levels": levels,
        **extra,
    }


# A posted job's duration_days for an Upwork bucket (only the bucket matters).
_BUCKET_DAYS = {"lt_1m": 14, "1_3m": 60, "3_6m": 120, "6m_plus": 240}


def evaluate(table: JobBudgetTable, test: pd.DataFrame) -> dict:
    """Holdout metrics of the served path itself (rounded VND, fallbacks included)."""
    preds = [
        table.suggest(c, l if isinstance(l, str) else None, _BUCKET_DAYS.get(b) if isinstance(b, str) else None)
        for c, l, b in zip(test["category"], test["level"], test["bucket"])
    ]
    y = test["usd"].to_numpy() * config.USD_TO_VND
    p50 = np.array([p["p50"] for p in preds], dtype=float)
    lo = np.array([p["p25"] for p in preds], dtype=float)
    hi = np.array([p["p75"] for p in preds], dtype=float)
    err = np.abs(y - p50)
    ly, lp = np.log(y), np.log(p50)
    r2_log = 1 - ((ly - lp) ** 2).sum() / ((ly - ly.mean()) ** 2).sum()
    spearman = float(np.corrcoef(pd.Series(y).rank(), pd.Series(p50).rank())[0, 1])
    return {
        "n": int(len(y)),
        "medae_vnd": float(np.median(err)),
        "mae_vnd": float(err.mean()),
        "rmse_vnd": float(np.sqrt((err**2).mean())),
        "r2_log": float(r2_log),
        "spearman": spearman,
        "coverage_p25_p75": float(((y >= lo) & (y <= hi)).mean()),
    }


def main() -> None:
    train_raw, test_raw = load_2023(), load_2025()
    cap = float(train_raw["usd"].quantile(config.PRICE_UPPER_Q))
    train, test = clean(train_raw, cap), clean(test_raw, cap)
    levels = fit_levels(train)

    metrics = {g: evaluate(JobBudgetTable(artifact(levels, g)), test) for g in GRANULARITIES}
    base = metrics["category"]["medae_vnd"]
    serving = "category"
    for g in ("category_level", "category_level_duration"):
        lift = 1 - metrics[g]["medae_vnd"] / base
        metrics[g]["medae_lift_vs_category"] = lift
        if lift >= LIFT_TO_SERVE:
            serving = g  # the finest one that passes the gate

    all_rows = pd.concat([train, test], ignore_index=True)
    out = artifact(
        fit_levels(all_rows),
        serving,
        built_at=dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
        rows={"train_2023": int(len(train)), "holdout_2025": int(len(test)), "cap_usd": cap},
        decision_rule=f"serve the finest grouping whose holdout MedAE beats the category median by >= {LIFT_TO_SERVE:.0%}",
        holdout_2025=metrics,
    )
    ARTIFACT_PATH.write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(json.dumps({"serving": serving, "rows": out["rows"], "holdout_2025": metrics}, indent=1))


if __name__ == "__main__":
    main()
