"""Test cold-start (§5, §8): thiếu feature lịch sử → fallback + confidence='low'
+ range RỘNG HƠN so với request đầy đủ thông tin. Không crash với mọi asset_type."""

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


def _post(client, payload):
    r = client.post("/api/v1/pricing/suggest-price", json=payload)
    assert r.status_code == 200
    return r.json()


@needs_model
@pytest.mark.parametrize("asset_type", config.ASSET_TYPES)
def test_coldstart_moi_asset_type_khong_crash(client, asset_type):
    """Request tối thiểu (chỉ asset_type — seller mới tinh, catalog trống)."""
    body = _post(client, {"asset_type": asset_type})
    pr = body["price_range"]
    assert 0 < pr["p25"] <= pr["p50"] <= pr["p75"]
    assert body["confidence"] == "low"


@needs_model
def test_coldstart_range_rong_hon_request_day_du(client):
    cold = _post(client, {"asset_type": "DESIGN"})
    full = _post(
        client,
        {
            "asset_type": "DESIGN",
            "description": "Vector branding kit with logo, typography and figma prototype",
            "seller_rating": 4.9,
            "seller_reviews_count": 250,
            "similar_assets_avg_price_vnd": 1_500_000,
        },
    )
    assert full["confidence"] == "medium"
    cold_width = cold["price_range"]["p75"] - cold["price_range"]["p25"]
    full_width = full["price_range"]["p75"] - full["price_range"]["p25"]
    assert cold_width > full_width


@needs_model
def test_mo_ta_ngoai_phan_phoi_ha_confidence(client):
    """description_length vượt P99 của train → out-of-distribution → 'low' (§8)."""
    body = _post(
        client,
        {
            "asset_type": "SOURCE_CODE",
            "description_length": 99_999,
            "seller_rating": 5.0,
            "seller_reviews_count": 10,
        },
    )
    assert body["confidence"] == "low"
