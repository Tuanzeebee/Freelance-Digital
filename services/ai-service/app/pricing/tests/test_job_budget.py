"""ADR-009 job budget: lookup falls back finest -> coarser, VND is postable, the gate is honoured."""

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.pricing.job_budget import JobBudgetTable, duration_bucket, get_table, round_vnd
from app.pricing.router import router
from app.pricing.src.job_budget.build import category_2023, category_from_text

ARTIFACT = {
    "exchange_rate": 26_000,
    "serving": "category_level_duration",
    "category_fallback": {"blockchain": "programming"},
    "levels": {
        "global": [20, 100, 300, 5000],
        "category": {"programming": [40, 100, 500, 2000], "music": [25, 60, 250, 80]},
        "category_level": {"programming|expert": [100, 300, 1000, 400]},
        "category_level_duration": {"programming|expert|3_6m": [500, 1500, 4000, 60]},
    },
}


def test_duration_bucket_edges():
    assert [duration_bucket(d) for d in (1, 29, 30, 90, 91, 180, 181)] == [
        "lt_1m", "lt_1m", "1_3m", "1_3m", "3_6m", "3_6m", "6m_plus"]


def test_round_vnd_clamps_to_job_service_bounds():
    assert round_vnd(1) == 100_000
    assert round_vnd(2_640_000) == 2_600_000
    assert round_vnd(9e12) == 2_000_000_000


def test_finest_group_then_fallbacks():
    t = JobBudgetTable(ARTIFACT)
    fine = t.suggest("programming", "expert", 120)
    assert (fine["basis"], fine["p50"], fine["sample_size"]) == ("category_level_duration", 39_000_000, 60)
    assert fine["confidence"] == "low"  # n < 100
    assert t.suggest("programming", "expert", 14)["basis"] == "category_level"  # no lt_1m row
    assert t.suggest("programming", None, None)["basis"] == "category"
    assert t.suggest("design", "beginner", 14)["basis"] == "global"  # no design rows at all


def test_blockchain_priced_as_programming_and_says_so():
    r = JobBudgetTable(ARTIFACT).suggest("blockchain", None, None)
    assert r["basis"] == "category" and r["p50"] == 2_600_000
    assert r["notes"] == ["blockchain_uses_programming"]


def test_serving_gate_caps_granularity():
    t = JobBudgetTable({**ARTIFACT, "serving": "category"})
    r = t.suggest("programming", "expert", 120)
    assert r["basis"] == "category" and r["confidence"] == "medium"


def test_quantiles_monotone_after_rounding():
    t = JobBudgetTable({**ARTIFACT, "levels": {**ARTIFACT["levels"], "global": [1, 1.2, 1.4, 50]}})
    r = t.suggest("design", None, None)
    assert r["p25"] <= r["p50"] <= r["p75"]


def test_category_mapping():
    assert category_2023("Web, Mobile & Software Dev", "Blockchain, NFT & Cryptocurrency") == "blockchain"
    assert category_2023("Design & Creative", "Audio & Music Production") == "music"
    assert category_2023("Writing", float("nan")) == "writing"
    assert category_2023("Accounting & Consulting", "Tax") is None
    assert category_from_text("['Solidity', 'React'] Build a DeFi dashboard") == "blockchain"
    assert category_from_text("['Figma'] Landing page") == "design"
    assert category_from_text("['Excel'] Data entry") is None


def test_committed_artifact_loads_for_every_category():
    t = get_table()
    assert t.serving in ("category", "category_level", "category_level_duration")
    for cat in ("design", "programming", "blockchain", "writing", "marketing", "music"):
        r = t.suggest(cat, "intermediate", 30)
        assert 100_000 <= r["p25"] <= r["p50"] <= r["p75"] <= 2_000_000_000


@pytest.fixture(scope="module")
def client() -> TestClient:
    app = FastAPI()
    app.include_router(router, prefix="/api/v1/pricing")
    return TestClient(app)


def test_endpoint_ok(client):
    r = client.post("/api/v1/pricing/job-budget", json={"category": "design", "level": "expert", "duration_days": 30})
    assert r.status_code == 200
    body = r.json()
    assert body["currency"] == "VND" and body["source"] == "upwork_job_posts"
    assert body["p25"] <= body["p50"] <= body["p75"]


@pytest.mark.parametrize("payload", [
    {},
    {"category": "cooking"},
    {"category": "design", "level": "guru"},
    {"category": "design", "duration_days": 0},
    {"category": "design", "duration_days": 366},
])
def test_endpoint_rejects_bad_input(client, payload):
    assert client.post("/api/v1/pricing/job-budget", json=payload).status_code == 422
