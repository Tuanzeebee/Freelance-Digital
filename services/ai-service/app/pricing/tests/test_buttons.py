"""U2c (v3 §3): 4 nút bấm — không bấm vẫn ra giá; lời khai bị chặn biên; điều khoản
bán nhân khoảng theo hệ số config; user sửa prefill → log correction."""

import json

import pytest

from app.pricing import config
from app.pricing.schemas import DECLARED_BUTTONS, SuggestPriceRequest
from app.pricing.service import PricingService


@pytest.fixture(scope="module")
def service() -> PricingService:
    return PricingService()


def _req(**kwargs) -> SuggestPriceRequest:
    return SuggestPriceRequest(asset_type="SOURCE_CODE", **kwargs)


def test_no_buttons_still_returns_valid_price(service):
    """v3 §6: user không bấm gì vẫn phải ra giá được — mọi nút do AI prefill."""
    res = service.suggest(_req(description="a simple python script"))
    assert 0 < res.price_range.p25 <= res.price_range.p50 <= res.price_range.p75
    assert set(res.declared_values) == set(DECLARED_BUTTONS)
    assert all(v == "ai_prefill" for v in res.declared_by.values())
    assert res.flags == []


def test_declared_by_user_when_button_pressed(service):
    res = service.suggest(_req(declared_scope="L", license_type="PERSONAL"))
    assert res.declared_by["declared_scope"] == "user"
    assert res.declared_by["license_type"] == "user"
    assert res.declared_by["declared_completeness"] == "ai_prefill"


def test_declaration_shifts_point_only_within_range(service):
    """Nút lời khai (§6B.3): dịch P50 bên trong [P25,P75], KHÔNG đổi biên khoảng giá."""
    lo = service.suggest(_req(declared_scope="S", declared_completeness="SNIPPET_TEMPLATE"))
    mid = service.suggest(_req(declared_scope="M", declared_completeness="COMPONENT_MODULE"))
    hi = service.suggest(_req(declared_scope="L", declared_completeness="FULL_PRODUCT"))

    # biên không đổi theo lời khai
    assert lo.price_range.p25 == hi.price_range.p25
    assert lo.price_range.p75 == hi.price_range.p75
    # điểm gợi ý đơn điệu theo mức khai và nằm trong biên
    assert lo.suggested_price <= mid.suggested_price <= hi.suggested_price
    assert lo.suggested_price < hi.suggested_price
    for r in (lo, mid, hi):
        assert r.price_range.p25 <= r.suggested_price <= r.price_range.p75


def test_license_multiplies_whole_range(service):
    """Nút điều khoản bán: đổi món hàng → nhân CẢ khoảng giá theo hệ số config."""
    base = service.suggest(_req(license_type="PERSONAL"))
    excl = service.suggest(_req(license_type="EXCLUSIVE"))
    k = config.LICENSE_MULTIPLIERS["EXCLUSIVE"]
    for attr in ("p25", "p50", "p75"):
        expected = getattr(base.price_range, attr) * k
        assert getattr(excl.price_range, attr) == pytest.approx(expected, rel=0.01)


def test_bundle_multiplies_whole_range(service):
    base = service.suggest(_req(bundle_level="FILE_ONLY"))
    docs = service.suggest(_req(bundle_level="DOCS_SUPPORT"))
    k = config.BUNDLE_MULTIPLIERS["DOCS_SUPPORT"]
    assert docs.price_range.p50 == pytest.approx(base.price_range.p50 * k, rel=0.01)


def test_correction_logged_when_user_overrides_prefill(service, tmp_path, monkeypatch):
    """User sửa prefill = label correction miễn phí → append corrections.jsonl."""
    path = tmp_path / "corrections.jsonl"
    monkeypatch.setattr(config, "CORRECTIONS_PATH", path)

    # prefill cho text này là FULL_PRODUCT ("complete") — user khai ngược lại
    service.suggest(
        _req(description="complete ecommerce platform", declared_completeness="SNIPPET_TEMPLATE")
    )
    lines = path.read_text(encoding="utf-8").strip().splitlines()
    assert len(lines) == 1
    rec = json.loads(lines[0])
    assert rec["button"] == "declared_completeness"
    assert rec["ai_prefill"] == "FULL_PRODUCT"
    assert rec["user_choice"] == "SNIPPET_TEMPLATE"


def test_no_correction_when_user_agrees_with_prefill(service, tmp_path, monkeypatch):
    path = tmp_path / "corrections.jsonl"
    monkeypatch.setattr(config, "CORRECTIONS_PATH", path)
    service.suggest(_req(description="complete ecommerce platform",
                         declared_completeness="FULL_PRODUCT"))
    assert not path.exists()


def test_subcategory_quantiles_used_when_provided(service):
    """Phán quyết GATE E2: serve median_subcategory — request có subcategory hợp lệ
    → dùng quantiles phân khúc mịn (khác nhóm category); nhóm lạ → fallback như cũ."""
    sub_q = service.cold.get("subcategory_price_quantiles_vnd", {})
    anchor_src, anchor_cat = config.PROXY_ANCHORS["SOURCE_CODE"]
    prefix = f"{anchor_src}|{anchor_cat}|"
    keys = [k for k in sub_q if k.startswith(prefix)]
    assert keys, "metadata phải có quantiles subcategory cho anchor SOURCE_CODE"

    # chọn nhóm có P50 khác nhóm category để thấy được sự khác biệt
    base = service.suggest(_req())
    key = max(keys, key=lambda k: abs(sub_q[k][1] - base.price_range.p50))
    subcategory = key.removeprefix(prefix)

    res = service.suggest(_req(subcategory=subcategory))
    expected_p50 = max(int(round(sub_q[key][1], -3)), 1_000)
    assert res.suggested_price == expected_p50
    assert res.pricing_source == "baseline"

    unknown = service.suggest(_req(subcategory="Không Tồn Tại"))
    assert unknown.suggested_price == base.suggested_price  # fallback nhóm category
