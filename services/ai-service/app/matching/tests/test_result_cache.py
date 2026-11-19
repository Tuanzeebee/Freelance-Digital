"""TTLCache + its use in /match and the vi->en translation (ADR-057)."""

from __future__ import annotations

import pytest

import app.matching.router as matching_router
from app.matching.schemas import MatchRequest
from app.matching.services.bm25_index import FreelancerBM25Index
from app.matching.services.result_cache import TTLCache
from app.matching.services.translator import TranslationError


def test_get_returns_value_before_ttl_and_none_after():
    now = [0.0]
    c = TTLCache(maxsize=2, ttl=10, clock=lambda: now[0])
    c.set("k", 1)
    assert c.get("k") == 1
    now[0] = 10.1
    assert c.get("k") is None
    assert len(c) == 0


def test_evicts_least_recently_used_at_maxsize():
    c = TTLCache(maxsize=2, ttl=60)
    c.set("a", 1)
    c.set("b", 2)
    c.get("a")
    c.set("c", 3)
    assert c.get("b") is None and c.get("a") == 1 and c.get("c") == 3


VI_REQ = MatchRequest(
    title="Thiết kế logo", description="cần logo cho quán cà phê", required_skills=["logo"], top_k=5
)


@pytest.fixture()
def sbert_calls(tmp_path, monkeypatch):
    calls: list[str] = []
    monkeypatch.setattr(matching_router, "_bm25_index", FreelancerBM25Index())
    monkeypatch.setattr(matching_router, "_INDEX_PATH", tmp_path / "bm25.pkl")
    monkeypatch.setattr(matching_router, "_sbert_search", lambda text: calls.append(text) or [])
    return calls


def test_match_second_call_hits_cache(sbert_calls):
    assert matching_router.match(VI_REQ) == matching_router.match(VI_REQ)
    assert len(sbert_calls) == 1


def test_match_cache_cleared_after_index_write(sbert_calls):
    matching_router.match(VI_REQ)
    matching_router.apply_match_card({"account_id": "x", "active": False})
    matching_router.match(VI_REQ)
    assert len(sbert_calls) == 2


def test_match_cache_cleared_after_register(sbert_calls):
    matching_router.match(VI_REQ)
    matching_router.register_freelancer(
        matching_router.FreelancerProfile(id="f1", title="Logo designer", skills=["logo"])
    )
    matching_router.match(VI_REQ)
    assert len(sbert_calls) == 2


def test_translation_is_cached(monkeypatch):
    calls: list[str] = []
    monkeypatch.setattr(
        matching_router._translator, "translate_vi_to_en", lambda text: calls.append(text) or "logo"
    )
    assert matching_router._translate("thiết kế logo") == "logo"
    assert matching_router._translate("thiết kế logo") == "logo"
    assert len(calls) == 1


def test_translation_error_is_not_cached(monkeypatch):
    answers = iter([TranslationError("down"), "logo"])

    def flaky(text):
        a = next(answers)
        if isinstance(a, Exception):
            raise a
        return a

    monkeypatch.setattr(matching_router._translator, "translate_vi_to_en", flaky)
    with pytest.raises(TranslationError):
        matching_router._translate("thiết kế logo")
    assert matching_router._translate("thiết kế logo") == "logo"
