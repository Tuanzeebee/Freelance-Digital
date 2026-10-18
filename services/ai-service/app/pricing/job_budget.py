"""Job budget, effort and duration suggestion (ADR-013; replaces ADR-009's Upwork quantiles).

Budget = VN day rate (category x level, from TopCV 2025-2026 salary medians in
``vn_day_rates.json``, hand-compiled with a source per cell) x effort in work days.
Effort (hours) and calendar duration come from real hourly contracts in
``job_estimate_tables.json``, built by ``python -m app.pricing.src.job_budget.build``
with a gate fixed before the numbers were seen. Lookups fall back from the finest
group with enough contracts to coarser ones; no invented multiplier.
"""

from __future__ import annotations

import json
import math
import re
import threading
import unicodedata
from collections.abc import Sequence
from pathlib import Path

PRICING_DIR = Path(__file__).resolve().parent
TABLES_PATH = PRICING_DIR / "job_estimate_tables.json"
RATES_PATH = PRICING_DIR / "vn_day_rates.json"

CATEGORIES = ("design", "programming", "blockchain", "writing", "marketing", "music")
LEVELS = ("beginner", "intermediate", "expert")
DEFAULT_LEVEL = "intermediate"

# Monthly salary -> what an employer pays per work day: 22 working days, plus the 21.5%
# social, health and unemployment insurance employers pay on top (17.5% + 3% + 1%).
WORKING_DAYS = 22
EMPLOYER_COST = 1.215
HOURS_PER_DAY = 8

# job-service budget bounds (validate.go): a suggestion is always postable.
MIN_VND, MAX_VND = 100_000, 2_000_000_000

# Service type per category, fixed in the S1 spec before the gate ran: first match wins.
SERVICES: dict[str, tuple[tuple[str, str], ...]] = {
    "design": (
        ("logo", r"logo"),
        ("ui_ux", r"ui/ux|ux/ui|\bui\b|\bux\b|figma|app design|website design|giao diện"),
        ("video", r"video|motion|animation|after effects|dựng phim|hoạt hình"),
        ("illustration", r"illustrat|drawing|minh hoạ|minh họa|vẽ"),
        ("print", r"banner|flyer|poster|brochure|packaging|bao bì|brand|nhận diện"),
    ),
    "programming": (
        ("website", r"wordpress|shopify|website|web site|landing page|web app|trang web"),
        ("mobile_app", r"mobile app|android|\bios\b|flutter|react native|ứng dụng di động|app di động"),
        ("automation", r"scrap|crawl|\bbot\b|automation|\bscript|tự động"),
    ),
    "writing": (
        ("article", r"article|blog|bài viết|content writ"),
        ("translation", r"translat|dịch thuật|biên dịch|phiên dịch"),
        ("copywriting", r"copywrit|product description|mô tả sản phẩm"),
    ),
    "marketing": (
        ("seo", r"\bseo\b"),
        ("social", r"social media|facebook|instagram|tiktok|fanpage"),
        ("ads", r"\bads\b|google ads|ppc|quảng cáo"),
        ("lead_gen", r"lead gen"),
        ("email", r"email marketing|newsletter"),
    ),
    "music": (
        ("mixing", r"\bmix|master"),
        ("voice", r"voice ?over|lồng tiếng"),
        ("composition", r"compos|song|\bbeat|jingle|nhạc"),
    ),
    "blockchain": (
        ("smart_contract", r"smart contract|solidity|hợp đồng thông minh"),
        ("nft", r"\bnft\b"),
        ("dapp", r"dapp|defi|web3"),
    ),
}
_SERVICE_RE = {c: tuple((n, re.compile(p, re.I)) for n, p in items) for c, items in SERVICES.items()}

# Work-day bands for the duration table: (upper bound inclusive, name); above the last is gt_30d.
EFFORT_BANDS = ((1, "le_1d"), (3, "1_3d"), (10, "3_10d"), (30, "10_30d"))


def service_of(category: str, text: str) -> str | None:
    text = unicodedata.normalize("NFC", text)
    return next((name for name, rx in _SERVICE_RE.get(category, ()) if rx.search(text)), None)


def effort_band(days: float) -> str:
    return next((name for limit, name in EFFORT_BANDS if days <= limit), "gt_30d")


def hours_to_days(hours: float) -> int:
    return int(min(365, max(1, round(hours / HOURS_PER_DAY))))


def round_vnd(v: float) -> int:
    """Nearest 100.000 VND (budgets are typed in round numbers), within job-service bounds."""
    return int(min(MAX_VND, max(MIN_VND, round(v / 100_000) * 100_000)))


def calendar_days(days: float, effort_days: int) -> int:
    """One person working 8h a day cannot finish in fewer calendar days than work days."""
    return max(effort_days, math.ceil(days))


def day_rate(monthly_vnd: float) -> float:
    return monthly_vnd / WORKING_DAYS * EMPLOYER_COST


def _cell(rates: dict, category: str, level: str) -> dict | None:
    return rates["rates"].get(rates.get("fallback", {}).get(category, category), {}).get(level)


def validate_rates(rates: dict) -> list[str]:
    """Every category x level resolves to a sourced [low, high] with low < high, and the
    midpoint never falls as the level rises."""
    errors = []
    for cat in CATEGORIES:
        mids = []
        for level in LEVELS:
            cell = _cell(rates, cat, level)
            if not cell:
                errors.append(f"{cat}/{level}: missing")
                continue
            lo, hi = cell["monthly"]
            if not 0 < lo < hi:
                errors.append(f"{cat}/{level}: need 0 < low < high")
            if not cell.get("source") or not cell.get("url"):
                errors.append(f"{cat}/{level}: no source")
            mids.append((lo + hi) / 2)
        if any(b < a for a, b in zip(mids, mids[1:])):
            errors.append(f"{cat}: midpoint falls with level")
    return errors


def _lookup(table: dict, candidates: list[tuple[str, str | None]]) -> tuple[str, list[float]]:
    """First row along the finest-first candidates, starting at the gate's serving level."""
    names = [g for g, _ in candidates] + ["global"]
    for granularity, key in candidates[names.index(table["serving"]):]:
        row = table["levels"][granularity].get(key) if key else None
        if row:
            return granularity, row
    return "global", table["levels"]["global"]


def _quantiles(values: Sequence[int]) -> dict:
    return dict(zip(("p25", "p50", "p75"), values))


class JobEstimator:
    def __init__(self, tables: dict, rates: dict) -> None:
        self.tables = tables
        self.rates = rates

    @classmethod
    def load(cls) -> "JobEstimator":
        return cls(*(json.loads(p.read_text(encoding="utf-8")) for p in (TABLES_PATH, RATES_PATH)))

    def effort_row(self, category: str, service: str | None) -> tuple[str, list[float]]:
        """Hours [p25, p50, p75, n] and the group used."""
        return _lookup(self.tables["effort"], [
            ("category_service", f"{category}|{service}" if service else None),
            ("category", category),
        ])

    def duration_row(self, category: str, effort_days: int) -> tuple[str, list[float]]:
        """Calendar days [p25, p50, p75, n] for this much work, and the group used."""
        band = effort_band(effort_days)
        return _lookup(self.tables["duration"], [("category_band", f"{category}|{band}"), ("band", band)])

    def suggest(
        self,
        category: str,
        level: str | None,
        title: str | None,
        skills: Sequence[str],
        effort_days: int | None,
    ) -> dict:
        notes = []
        if category in self.rates.get("fallback", {}):
            notes.append(f"{category}_uses_{self.rates['fallback'][category]}_rates")
        level = level or DEFAULT_LEVEL
        cell = _cell(self.rates, category, level)
        if cell.get("note"):
            notes.append(cell["note"])
        lo, hi = (day_rate(m) for m in cell["monthly"])
        mid = (lo + hi) / 2

        e_basis, e_row = self.effort_row(category, service_of(category, " ".join([title or "", *skills])))
        effort = [hours_to_days(h) for h in e_row[:3]]
        used = effort_days or effort[1]
        d_basis, d_row = self.duration_row(category, used)
        duration = [calendar_days(d, used) for d in d_row[:3]]

        b25, b50, b75 = (round_vnd(rate * used) for rate in (lo, mid, hi))
        return {
            "p25": b25,
            "p50": max(b25, b50),
            "p75": max(b25, b50, b75),
            "currency": "VND",
            "effort_days": _quantiles(effort),
            "used_effort_days": used,
            "effort_basis": e_basis,
            "effort_sample_size": int(e_row[3]),
            "day_rate": {k: int(round(v, -3)) for k, v in (("lo", lo), ("mid", mid), ("hi", hi))},
            "rate_level": level,
            "rate_source": self.rates["source"],
            "duration_days": _quantiles(duration),
            "duration_basis": d_basis,
            "duration_sample_size": int(d_row[3]),
            # Contracts are an international proxy for effort: never "high".
            "confidence": "medium" if e_basis != "global" and e_row[3] >= 100 else "low",
            "source": "vn_salary_topcv_2025_2026",
            "notes": notes,
        }


_lock = threading.Lock()
_estimator: JobEstimator | None = None


def get_estimator() -> JobEstimator:
    """Loaded once per process (double-checked lock, like pricing.service.get_service)."""
    global _estimator
    if _estimator is None:
        with _lock:
            if _estimator is None:
                _estimator = JobEstimator.load()
    return _estimator
