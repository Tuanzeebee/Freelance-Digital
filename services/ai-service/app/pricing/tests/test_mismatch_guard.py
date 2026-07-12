"""§6B (v3): mismatch guard — bịa complexity → low confidence + cap theo evidence;
file lớn + mô tả sơ sài → chỉ nới range, không phạt giá."""

import pytest

from app.pricing.schemas import SuggestPriceRequest
from app.pricing.service import PricingService
from app.pricing.src.features.mismatch import MismatchGuard, text_complexity_score

# ---------- unit: MismatchGuard với stats kiểm soát được ----------

TOY_STATS = {
    "text": {"SOURCE_CODE": list(range(11))},  # điểm text 0..10
    "evidence": {"SOURCE_CODE": [float(10 ** k) for k in range(1, 7)]},  # 10KB..1GB
    "placeholder_evidence": True,
}


def test_percentile_monotonic():
    guard = MismatchGuard(TOY_STATS)
    lo = guard.check("SOURCE_CODE", text_score=0.0, file_size_kb=10.0)
    hi = guard.check("SOURCE_CODE", text_score=10.0, file_size_kb=10.0)
    assert hi.text_pct > lo.text_pct


def test_mismatch_when_text_far_exceeds_evidence():
    guard = MismatchGuard(TOY_STATS)
    r = guard.check("SOURCE_CODE", text_score=10.0, file_size_kb=3.0)
    assert r.mismatch and not r.sparse_description


def test_sparse_when_evidence_far_exceeds_text():
    guard = MismatchGuard(TOY_STATS)
    r = guard.check("SOURCE_CODE", text_score=0.0, file_size_kb=1e6)
    assert r.sparse_description and not r.mismatch


def test_no_flag_when_consistent():
    guard = MismatchGuard(TOY_STATS)
    r = guard.check("SOURCE_CODE", text_score=5.0, file_size_kb=1000.0)
    assert not r.mismatch and not r.sparse_description


def test_text_complexity_score_deterministic():
    s = text_complexity_score("enterprise kubernetes microservice platform", "SOURCE_CODE")
    assert s == text_complexity_score(
        "enterprise kubernetes microservice platform", "SOURCE_CODE"
    )
    assert s > text_complexity_score("small fix", "SOURCE_CODE")


# ---------- integration: service với stats bootstrap thật ----------


@pytest.fixture(scope="module")
def service() -> PricingService:
    svc = PricingService()
    assert svc.guard is not None, "guard phải bật được từ stats bootstrap"
    return svc


ENTERPRISE_TEXT = (
    "complete enterprise microservice platform with kubernetes oauth payment"
    " realtime encryption system"
)


def test_case_spec_6b6_tiny_file_enterprise_text(service):
    """Case bắt buộc §6B.6: file 3KB + mô tả enterprise microservice →
    confidence=low + flag + giá bám evidence (cap)."""
    honest = service.suggest(
        SuggestPriceRequest(asset_type="SOURCE_CODE", description=ENTERPRISE_TEXT)
    )
    gamed = service.suggest(
        SuggestPriceRequest(
            asset_type="SOURCE_CODE", description=ENTERPRISE_TEXT, file_size_kb=3.0
        )
    )
    assert "text_evidence_mismatch" in gamed.flags
    assert gamed.confidence == "low"
    # giá bám nhánh evidence: bịa mô tả to + file bé KHÔNG được giá cao hơn
    assert gamed.suggested_price <= honest.suggested_price
    assert gamed.price_range.p25 <= gamed.suggested_price <= gamed.price_range.p75


def test_case_spec_6b6_big_file_sparse_text(service):
    """Case bắt buộc §6B.6: file lớn + mô tả 1 câu → CHỈ nới range, không kéo giá sập."""
    base = service.suggest(
        SuggestPriceRequest(asset_type="SOURCE_CODE", description="a tool")
    )
    sparse = service.suggest(
        SuggestPriceRequest(
            asset_type="SOURCE_CODE", description="a tool", file_size_kb=500_000.0
        )
    )
    assert "sparse_description" in sparse.flags
    assert "text_evidence_mismatch" not in sparse.flags
    # không phạt giá — điểm gợi ý không bị kéo xuống
    assert sparse.suggested_price >= base.suggested_price * 0.99
    # range được nới
    assert sparse.price_range.p25 <= base.price_range.p25
    assert sparse.price_range.p75 >= base.price_range.p75


def test_buttons_cannot_beat_evidence_cap(service):
    """§6B.3: khi có cờ mismatch, KHÔNG nút nào (kể cả license EXCLUSIVE) tạo giá
    vượt cap evidence."""
    gamed_max_buttons = service.suggest(
        SuggestPriceRequest(
            asset_type="SOURCE_CODE",
            description=ENTERPRISE_TEXT,
            file_size_kb=3.0,
            declared_scope="L",
            declared_completeness="FULL_PRODUCT",
            license_type="EXCLUSIVE",
            bundle_level="DOCS_SUPPORT",
        )
    )
    gamed_plain = service.suggest(
        SuggestPriceRequest(
            asset_type="SOURCE_CODE", description=ENTERPRISE_TEXT, file_size_kb=3.0
        )
    )
    assert "text_evidence_mismatch" in gamed_max_buttons.flags
    # bấm hết nút cũng không vượt được cap của bản không bấm gì
    assert gamed_max_buttons.suggested_price <= gamed_plain.suggested_price * 1.01


def test_no_evidence_no_guard_flags(service):
    """Bootstrap không gửi evidence → guard không chạy (giới hạn ghi README)."""
    res = service.suggest(
        SuggestPriceRequest(asset_type="SOURCE_CODE", description=ENTERPRISE_TEXT)
    )
    assert res.flags == []
