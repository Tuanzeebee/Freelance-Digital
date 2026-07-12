"""Production concurrency: singleton không load trùng artifact; suggest an toàn đa luồng."""

import threading
from concurrent.futures import ThreadPoolExecutor

import app.pricing.service as service_mod
from app.pricing.schemas import SuggestPriceRequest


def test_get_service_initializes_exactly_once_under_concurrency(monkeypatch):
    """N request đầu tiên đồng thời → chỉ 1 lần load artifact (lru_cache cũ bị race)."""
    calls = {"n": 0}
    barrier = threading.Barrier(32)

    class FakeService:
        def __init__(self):
            calls["n"] += 1

    monkeypatch.setattr(service_mod, "PricingService", FakeService)
    monkeypatch.setattr(service_mod, "_service", None)

    def hit():
        barrier.wait()  # ép 32 luồng cùng vào get_service một lúc
        return service_mod.get_service()

    with ThreadPoolExecutor(32) as ex:
        results = list(ex.map(lambda _: hit(), range(32)))

    assert calls["n"] == 1
    assert all(r is results[0] for r in results)


def test_suggest_thread_safe_and_consistent():
    """100 luồng gọi cùng request → mọi response giống hệt nhau (không state đua)."""
    svc = service_mod.PricingService()
    req = SuggestPriceRequest(
        asset_type="SOURCE_CODE", description="complete platform", declared_scope="L"
    )
    expected = svc.suggest(req)
    with ThreadPoolExecutor(100) as ex:
        results = list(ex.map(lambda _: svc.suggest(req), range(500)))
    assert all(r == expected for r in results)


def test_corrections_log_no_interleaving_under_threads(tmp_path, monkeypatch):
    """Nhiều luồng cùng ghi correction → mỗi dòng jsonl vẫn là JSON hợp lệ."""
    import json

    from app.pricing import config

    path = tmp_path / "corrections.jsonl"
    monkeypatch.setattr(config, "CORRECTIONS_PATH", path)
    svc = service_mod.PricingService()
    req = SuggestPriceRequest(
        asset_type="DESIGN",
        description="complete branding",  # prefill FULL_PRODUCT
        declared_completeness="SNIPPET_TEMPLATE",  # user sửa → log
    )
    with ThreadPoolExecutor(50) as ex:
        list(ex.map(lambda _: svc.suggest(req), range(200)))

    lines = path.read_text(encoding="utf-8").strip().splitlines()
    assert len(lines) == 200
    for line in lines:
        json.loads(line)  # dòng nào hỏng sẽ raise
