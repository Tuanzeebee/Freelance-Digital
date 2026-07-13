"""Test API (§5): schema response đúng §2; p25≤p50≤p75; giá > 0; input sai → 422."""

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.pricing import config
from app.pricing.router import router

needs_model = pytest.mark.skipif(
    not (config.MODELS_DIR / "metadata.json").exists(),
    reason="chưa train model (không có artifact local)",
)


@pytest.fixture(scope="module")
def client() -> TestClient:
    app = FastAPI()
    app.include_router(router, prefix="/api/v1/pricing")
    return TestClient(app)


FULL_REQUEST = {
    "asset_type": "SOURCE_CODE",
    "description": "Microservice payment API with OAuth encryption " * 5,
    "seller_rating": 4.8,
    "seller_reviews_count": 120,
    "similar_assets_avg_price_vnd": 2_000_000,
}


@needs_model
def test_health(client):
    r = client.get("/api/v1/pricing/health")
    assert r.status_code == 200
    assert r.json()["model_loaded"] is True


@needs_model
def test_suggest_price_schema_va_range_hop_le(client):
    r = client.post("/api/v1/pricing/suggest-price", json=FULL_REQUEST)
    assert r.status_code == 200
    body = r.json()
    pr = body["price_range"]
    assert 0 < pr["p25"] <= pr["p50"] <= pr["p75"]
    assert body["suggested_price"] == pr["p50"]
    assert body["currency"] == "VND"
    assert body["mode"] == "bootstrap"
    assert body["pricing_source"] in {"model", "baseline", "rule_based"}
    assert len(body["top_factors"]) > 0


@needs_model
def test_bootstrap_khong_bao_gio_high_confidence(client):
    """§11: cấm confidence='high' khi đang ở tầng bootstrap/rule_based."""
    r = client.post("/api/v1/pricing/suggest-price", json=FULL_REQUEST)
    assert r.json()["confidence"] in {"medium", "low"}


@needs_model
@pytest.mark.parametrize(
    "bad",
    [
        {"asset_type": "SOURCE_CODE", "seller_rating": 9},  # rating ngoài [0,5] (§8)
        {"asset_type": "SOURCE_CODE", "seller_reviews_count": -1},
        {"asset_type": "NFT_GIF"},  # asset_type không tồn tại
        {},  # thiếu asset_type
    ],
)
def test_input_sai_tra_422(client, bad):
    assert client.post("/api/v1/pricing/suggest-price", json=bad).status_code == 422
