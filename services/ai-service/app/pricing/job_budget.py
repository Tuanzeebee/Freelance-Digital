"""Job budget suggestion (ADR-009): P25/P50/P75 of what clients posted as a FIXED
budget for similar jobs, by category x experience level x duration, from real
Upwork job posts. Not Module 2's asset pricing (Fiverr gig prices, 5-20x too low
for a project brief).

Built by ``python -m app.pricing.src.job_budget.build`` into
``job_budget_quantiles.json`` next to this file (small, committed, so the API
works without the gitignored raw data). Lookup falls back from the finest group
with enough jobs to coarser ones; it never invents a multiplier.
"""

from __future__ import annotations

import json
import threading
from pathlib import Path

ARTIFACT_PATH = Path(__file__).resolve().parent / "job_budget_quantiles.json"

CATEGORIES = ("design", "programming", "blockchain", "writing", "marketing", "music")
LEVELS = ("beginner", "intermediate", "expert")
# Upwork's duration choices; a job's duration_days lands in one of them.
DURATION_BUCKETS = ("lt_1m", "1_3m", "3_6m", "6m_plus")

# job-service budget bounds (validate.go): a suggestion is always postable.
MIN_VND, MAX_VND = 100_000, 2_000_000_000


def duration_bucket(days: int) -> str:
    if days < 30:
        return "lt_1m"
    if days <= 90:
        return "1_3m"
    if days <= 180:
        return "3_6m"
    return "6m_plus"


def round_vnd(v: float) -> int:
    """Nearest 100.000 VND (budgets are typed in round numbers), within job-service bounds."""
    return int(min(MAX_VND, max(MIN_VND, round(v / 100_000) * 100_000)))


class JobBudgetTable:
    """The artifact: quantile rows [p25, p50, p75, n] in USD at each granularity."""

    def __init__(self, artifact: dict) -> None:
        self.meta = artifact
        self.rate = float(artifact["exchange_rate"])
        self.levels = artifact["levels"]
        self.fallback = artifact.get("category_fallback", {})
        self.serving = artifact["serving"]  # finest granularity that passed the gate

    @classmethod
    def load(cls, path: Path = ARTIFACT_PATH) -> "JobBudgetTable":
        return cls(json.loads(path.read_text(encoding="utf-8")))

    def suggest(self, category: str, level: str | None, duration_days: int | None) -> dict:
        notes = []
        cat = category
        if cat in self.fallback:
            notes.append(f"{cat}_uses_{self.fallback[cat]}")
            cat = self.fallback[cat]
        bucket = duration_bucket(duration_days) if duration_days else None

        # Finest first, only as fine as the serving granularity allows.
        order = ["category_level_duration", "category_level", "category"]
        order = order[order.index(self.serving):]
        candidates = {
            "category_level_duration": f"{cat}|{level}|{bucket}" if level and bucket else None,
            "category_level": f"{cat}|{level}" if level else None,
            "category": cat,
        }
        for granularity in order:
            key = candidates[granularity]
            row = self.levels[granularity].get(key) if key else None
            if row:
                return self._response(row, granularity, notes)
        return self._response(self.levels["global"], "global", notes)

    def _response(self, row: list[float], basis: str, notes: list[str]) -> dict:
        p25, p50, p75, n = row
        lo, mid, hi = (round_vnd(v * self.rate) for v in (p25, p50, p75))
        return {
            "p25": lo,
            "p50": max(lo, mid),
            "p75": max(lo, mid, hi),
            "currency": "VND",
            "basis": basis,
            "sample_size": int(n),
            # Proxy data (Upwork, USD): never "high"; a coarse fallback is "low".
            "confidence": "medium" if basis != "global" and n >= 100 else "low",
            "source": "upwork_job_posts",
            "exchange_rate": self.rate,
            "notes": notes,
        }


_lock = threading.Lock()
_table: JobBudgetTable | None = None


def get_table() -> JobBudgetTable:
    """Loaded once per process (double-checked lock, like pricing.service.get_service)."""
    global _table
    if _table is None:
        with _lock:
            if _table is None:
                _table = JobBudgetTable.load()
    return _table
