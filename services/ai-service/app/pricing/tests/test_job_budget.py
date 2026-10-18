"""ADR-013 job budget: VN day rate x effort days, effort and duration from real contracts."""

import copy
import json

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.pricing.job_budget import (
    RATES_PATH,
    JobEstimator,
    day_rate,
    effort_band,
    get_estimator,
    hours_to_days,
    round_vnd,
    service_of,
    validate_rates,
)
from app.pricing.router import router

RATES = json.loads(RATES_PATH.read_text(encoding="utf-8"))

# Hours / calendar days rows [p25, p50, p75, n].
TABLES = {
    "effort": {"serving": "category_service", "levels": {
        "global": [8, 24, 80, 5000],
        "category": {"design": [8, 16, 40, 900], "programming": [16, 40, 120, 2000]},
        "category_service": {"design|logo": [4, 8, 16, 300]},
    }},
    "duration": {"serving": "category_band", "levels": {
        "global": [3, 20, 90, 5000],
        "band": {"le_1d": [1, 3, 10, 800], "3_10d": [7, 21, 60, 700]},
        "category_band": {"design|le_1d": [1, 2, 5, 120]},
    }},
}


def est(tables=TABLES) -> JobEstimator:
    return JobEstimator(tables, RATES)


def test_committed_rates_are_complete_and_sourced():
    assert validate_rates(RATES) == []


def test_validate_rates_catches_gaps_and_falling_midpoints():
    bad = copy.deepcopy(RATES)
    del bad["rates"]["design"]["beginner"]
    bad["rates"]["marketing"]["expert"]["monthly"] = [1_000_000, 2_000_000]
    errors = validate_rates(bad)
    assert "design/beginner: missing" in errors
    assert any(e.startswith("marketing: midpoint") for e in errors)


def test_day_rate_is_monthly_over_22_days_plus_employer_insurance():
    assert round(day_rate(10_182_000), -3) == 562_000


def test_service_detection_vi_and_en():
    assert service_of("design", "Thiết kế logo cho quán cà phê") == "logo"
    assert service_of("design", "Video Editor") == "video"
    assert service_of("writing", "Bài viết cho dịch vụ spa") == "article"  # "dịch vụ" is not translation
    assert service_of("writing", "Biên dịch tài liệu kỹ thuật") == "translation"
    assert service_of("programming", "Write a product description") is None  # not \bscript
    assert service_of("programming", "Python scraper for shop prices") == "automation"
    assert service_of("cooking", "logo") is None


def test_effort_band_edges():
    assert [effort_band(d) for d in (1, 2, 3, 4, 10, 11, 30, 31)] == [
        "le_1d", "1_3d", "1_3d", "3_10d", "3_10d", "10_30d", "10_30d", "gt_30d"]


def test_hours_to_days_and_round_vnd():
    assert [hours_to_days(h) for h in (0.5, 16, 41, 99_999)] == [1, 2, 5, 365]
    assert round_vnd(1) == 100_000 and round_vnd(2_640_000) == 2_600_000 and round_vnd(9e12) == 2_000_000_000


def test_budget_is_day_rate_times_effort():
    r = est().suggest("design", "beginner", "Thiết kế logo", [], None)
    assert (r["effort_basis"], r["effort_days"], r["used_effort_days"]) == (
        "category_service", {"p25": 1, "p50": 1, "p75": 2}, 1)
    assert r["day_rate"] == {"lo": 562_000, "mid": 750_000, "hi": 937_000}
    assert (r["p25"], r["p50"], r["p75"]) == (600_000, 700_000, 900_000)
    assert r["source"] == "vn_salary_topcv_2025_2026" and r["currency"] == "VND"


def test_client_effort_days_win_and_drive_duration():
    r = est().suggest("design", "beginner", "Thiết kế logo", [], 8)
    assert r["used_effort_days"] == 8
    assert (r["p25"], r["p75"]) == (4_500_000, 7_500_000)
    assert r["duration_basis"] == "band"  # design|3_10d has no row
    assert r["duration_days"] == {"p25": 8, "p50": 21, "p75": 60}  # p25 raised to the 8 work days


def test_effort_falls_back_category_then_global():
    assert est().suggest("design", "expert", "Poster cho sự kiện", [], None)["effort_basis"] == "category"
    r = est().suggest("writing", None, None, [], None)
    assert r["effort_basis"] == "global" and r["confidence"] == "low"
    assert r["rate_level"] == "intermediate"


def test_gate_caps_granularity():
    capped = copy.deepcopy(TABLES)
    capped["effort"]["serving"] = "category"
    capped["duration"]["serving"] = "global"
    r = est(capped).suggest("design", "beginner", "logo", [], None)
    assert (r["effort_basis"], r["duration_basis"]) == ("category", "global")


def test_skills_count_for_service_detection():
    assert est().suggest("design", "beginner", "Bộ nhận diện quán", ["Logo"], None)["effort_basis"] == "category_service"


def test_rate_notes():
    assert "music_uses_design_rates" in est().suggest("music", "beginner", None, [], None)["notes"]
    assert "blockchain_expert_uses_software_engineer" in est().suggest("blockchain", "expert", None, [], None)["notes"]


def test_committed_artifacts_serve_every_category_and_level():
    e = get_estimator()
    for cat in ("design", "programming", "blockchain", "writing", "marketing", "music"):
        for level in ("beginner", "intermediate", "expert"):
            r = e.suggest(cat, level, None, [], None)
            assert 100_000 <= r["p25"] <= r["p50"] <= r["p75"] <= 2_000_000_000
            d = r["duration_days"]
            assert r["used_effort_days"] <= d["p25"] <= d["p50"] <= d["p75"]


@pytest.fixture(scope="module")
def client() -> TestClient:
    app = FastAPI()
    app.include_router(router, prefix="/api/v1/pricing")
    return TestClient(app)


def test_endpoint_ok_and_ignores_old_duration_field(client):
    r = client.post("/api/v1/pricing/job-budget", json={
        "category": "design", "level": "beginner", "title": "Logo", "skills": ["Figma"],
        "effort_days": 8, "duration_days": 30})
    assert r.status_code == 200
    body = r.json()
    assert body["used_effort_days"] == 8 and body["p25"] <= body["p50"] <= body["p75"]


@pytest.mark.parametrize("payload", [
    {},
    {"category": "cooking"},
    {"category": "design", "level": "guru"},
    {"category": "design", "effort_days": 0},
    {"category": "design", "effort_days": 366},
    {"category": "design", "title": "x" * 201},
    {"category": "design", "skills": ["x"] * 21},
    {"category": "design", "skills": ["x" * 51]},
])
def test_endpoint_rejects_bad_input(client, payload):
    assert client.post("/api/v1/pricing/job-budget", json=payload).status_code == 422


def test_gate_serves_finest_grouping_with_ten_percent_lift():
    from app.pricing.src.job_budget.build import choose_serving
    medae = {"global": 10.0, "band": 9.01, "category_band": 9.0}
    assert choose_serving(medae, "global", ["band", "category_band"]) == "category_band"  # exactly 10%
    assert choose_serving({**medae, "category_band": 9.02}, "global", ["band", "category_band"]) == "global"
    assert choose_serving({"category": 10.0, "category_service": 8.0}, "category", ["category_service"]) == "category_service"


def test_contract_category_falls_back_to_service_keywords():
    from app.pricing.src.job_budget.build import category_of
    assert category_of("Logo Design") == "design"
    assert category_of("Video Editor") == "design"  # no category keyword, but a design service
    assert category_of("Solidity smart contract audit") == "blockchain"
    assert category_of("Virtual Assistant") is None


def test_fit_keeps_only_groups_with_30_contracts():
    import pandas as pd

    from app.pricing.src.job_budget.build import fit_duration, fit_effort
    df = pd.DataFrame({
        "category": ["design"] * 30 + ["music"] * 29,
        "service": ["logo"] * 30 + [None] * 29,
        "hours": [8.0] * 59, "days": [3.0] * 59, "band": ["le_1d"] * 59,
    })
    e, d = fit_effort(df), fit_duration(df)
    assert set(e["category"]) == {"design"} and set(e["category_service"]) == {"design|logo"}
    assert e["global"][3] == 59 and set(d["category_band"]) == {"design|le_1d"}
