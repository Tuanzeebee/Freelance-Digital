"""Integration tests for the matching API — every routing branch (ADR-042).

Corpus = real rows from merged_clean.csv. Translator/SBERT models are never
downloaded: the vi branches monkeypatch the singleton instances in router.py,
which is exactly the seam the flow depends on (TranslationError contract).
"""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

import app.matching.router as matching_router
from app.matching.services.bm25_index import FreelancerBM25Index
from app.matching.services.translator import TranslationError
from main import app

MATCH_URL = "/api/v1/matching/match"
REGISTER_URL = "/api/v1/matching/freelancer/register"
HEALTH_URL = "/api/v1/matching/health"


def _target_profile(profiles):
    return next(p for p in profiles if p["title"].strip() and len(p["skills"]) >= 3)


@pytest.fixture()
def client(real_profiles):
    matching_router._bm25_index.build_index(real_profiles[:200])
    with TestClient(app) as c:
        yield c


def test_english_query_uses_bm25_branch(client, real_profiles):
    target = _target_profile(real_profiles[:200])
    resp = client.post(
        MATCH_URL,
        json={
            "title": target["title"],
            "required_skills": target["skills"],
            "top_k": 5,
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["retrieval_method"] == "bm25"
    assert body["matches"], "expected non-empty matches"
    assert len(body["matches"]) <= 5
    assert target["id"] in [m["id"] for m in body["matches"]]
    # every match carries an explanation for the client
    assert all(m["explanation"]["summary"] for m in body["matches"])


def _sbert_unavailable(monkeypatch):
    def boom(profiles):
        raise OSError("model not found")

    monkeypatch.setattr(matching_router._sbert_fallback, "ensure_built", boom)


def _sbert_returns(monkeypatch, candidates):
    monkeypatch.setattr(matching_router._sbert_fallback, "ensure_built", lambda profiles: None)
    monkeypatch.setattr(matching_router._sbert_fallback, "search", lambda text, top_k: candidates)


FAKE_SBERT = [
    {"id": "sb-1", "title": "React dev", "skills": ["react"], "sbert_score": 0.91},
    {"id": "sb-2", "title": "Designer", "skills": ["figma"], "sbert_score": 0.55},
]


def test_vietnamese_query_uses_sbert_first(client, monkeypatch):
    def must_not_translate(text):
        raise AssertionError("MT must not run when SBERT is available")

    monkeypatch.setattr(matching_router._translator, "translate_vi_to_en", must_not_translate)
    _sbert_returns(monkeypatch, FAKE_SBERT)

    resp = client.post(
        MATCH_URL,
        json={"title": "Cần lập trình viên React cho dashboard", "required_skills": ["react"], "top_k": 5},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["retrieval_method"] == "sbert"
    # skill-matching sb-1 must outrank sb-2
    assert [m["id"] for m in body["matches"]] == ["sb-1", "sb-2"]
    assert body["matches"][0]["retrieval_score"] == pytest.approx(0.91)


def test_unaccented_vietnamese_query_uses_sbert(client, monkeypatch):
    _sbert_returns(monkeypatch, FAKE_SBERT)
    resp = client.post(
        MATCH_URL,
        json={"title": "Can tuyen lap trinh vien React lam dashboard cho cong ty", "required_skills": ["react"]},
    )
    assert resp.status_code == 200
    assert resp.json()["retrieval_method"] == "sbert"


def test_vietnamese_query_falls_back_to_translation_when_sbert_unavailable(client, real_profiles, monkeypatch):
    target = _target_profile(real_profiles[:200])
    english_equivalent = target["title"] + " " + " ".join(target["skills"])
    _sbert_unavailable(monkeypatch)
    monkeypatch.setattr(matching_router._translator, "translate_vi_to_en", lambda text: english_equivalent)

    resp = client.post(
        MATCH_URL,
        json={"title": "Cần tuyển freelancer gấp cho dự án", "required_skills": target["skills"], "top_k": 5},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["retrieval_method"] == "bm25_translated"
    assert target["id"] in [m["id"] for m in body["matches"]]


def test_vietnamese_query_uses_raw_bm25_when_sbert_and_mt_fail(card_client, monkeypatch):
    def failing_translate(text):
        raise TranslationError("MT service offline")

    _sbert_unavailable(monkeypatch)
    monkeypatch.setattr(matching_router._translator, "translate_vi_to_en", failing_translate)
    matching_router.apply_match_card(_card("acc-react", headline="React developer", skills=["react", "typescript"]))
    matching_router.apply_match_card(_card("acc-logo", headline="Logo designer", skills=["illustrator"]))

    # Vietnamese postings keep English tech terms: "React" still matches without translation
    resp = card_client.post(MATCH_URL, json={"title": "Cần dev React làm dashboard", "required_skills": ["react"]})
    assert resp.status_code == 200
    body = resp.json()
    assert body["retrieval_method"] == "bm25"
    assert [m["id"] for m in body["matches"]] == ["acc-react"]


def test_register_then_searchable(client):
    size_before = client.get(HEALTH_URL).json()["bm25_index_size"]

    resp = client.post(
        REGISTER_URL,
        json={
            "id": "new-freelancer-001",
            "title": "Zzqx Solidity Auditor",
            "skills": ["zzqxsolidityaudit", "solidity"],
            "bio": "Smart contract security specialist",
            "rating": 4.8,
            "completion_rate": 0.97,
        },
    )
    assert resp.status_code == 201
    body = resp.json()
    assert body["bm25_index_size"] == size_before + 1
    assert body["sbert_indexed"] is False  # fallback model never loaded in tests

    match = client.post(
        MATCH_URL,
        json={"title": "zzqxsolidityaudit", "required_skills": ["solidity"], "top_k": 3},
    )
    assert match.json()["matches"][0]["id"] == "new-freelancer-001"


def test_matching_health_shape(client):
    resp = client.get(HEALTH_URL)
    assert resp.status_code == 200
    body = resp.json()
    assert body["bm25_index_size"] > 0
    assert body["sbert_loaded"] is False


@pytest.fixture()
def card_client(tmp_path, monkeypatch):
    """Empty index + tmp persistence path: needs no merged_clean.csv, never touches models/."""
    monkeypatch.setattr(matching_router, "_bm25_index", FreelancerBM25Index())
    monkeypatch.setattr(matching_router, "_INDEX_PATH", tmp_path / "bm25.pkl")
    with TestClient(app) as c:
        yield c


def test_match_returns_profile_fields(card_client):
    matching_router.apply_match_card(
        {
            "account_id": "acc-zz",
            "username": "zed",
            "display_name": "Zed Z",
            "avatar_url": "https://cdn/z.png",
            "headline": "Zzqxfigma designer",
            "bio": "",
            "skills": ["zzqxfigma"],
            "rating": 4.2,
            "rating_count": 1,
            "active": True,
        }
    )
    body = card_client.post(
        MATCH_URL, json={"title": "zzqxfigma", "required_skills": ["zzqxfigma"], "top_k": 3}
    ).json()
    top = body["matches"][0]
    assert top["id"] == "acc-zz"
    assert (top["username"], top["display_name"], top["avatar_url"], top["rating"]) == (
        "zed", "Zed Z", "https://cdn/z.png", 4.2,
    )


def test_match_empty_index_returns_empty_list(card_client):
    resp = card_client.post(MATCH_URL, json={"title": "python developer", "top_k": 3})
    assert resp.status_code == 200
    assert resp.json()["matches"] == []


def _card(account_id: str, headline: str, skills: list[str], bio: str = "") -> dict:
    return {"account_id": account_id, "username": account_id, "display_name": account_id, "avatar_url": "",
            "headline": headline, "bio": bio, "skills": skills, "rating": 4.0, "rating_count": 1, "active": True}


def test_match_no_shared_term_returns_empty(card_client):
    # BM25 returns its top-k even at score 0; a freelancer sharing no term with the job is no match.
    matching_router.apply_match_card(_card("acc-a", "Zzqxfigma designer", ["zzqxfigma"]))
    resp = card_client.post(MATCH_URL, json={"title": "python backend", "required_skills": ["django"], "top_k": 3})
    assert resp.status_code == 200
    assert resp.json()["matches"] == []


def test_match_shared_function_words_only_is_no_match(card_client):
    # Prose shares "a"/"in"/"for" with every bio; that is no match (seen live on p3e2e).
    matching_router.apply_match_card(_card("acc-g", "Zzqxgolang backend engineer", ["zzqxgolang"], bio="APIs in Go for a shop"))
    resp = card_client.post(MATCH_URL, json={"title": "Design a landing page in Zzqxfigma for a cafe", "top_k": 3})
    assert resp.json()["matches"] == []


def test_match_tiny_index_keeps_real_matches(card_client):
    # With 1-2 cards BM25Okapi scores a shared term at <= 0 (IDF), so the filter is on term overlap, not score.
    matching_router.apply_match_card(_card("acc-a", "Zzqxfigma designer", ["zzqxfigma"]))
    matching_router.apply_match_card(_card("acc-b", "Zzqxgolang engineer", ["zzqxgolang"]))
    body = card_client.post(MATCH_URL, json={"title": "zzqxfigma", "required_skills": ["zzqxfigma"], "top_k": 3}).json()
    assert [m["id"] for m in body["matches"]] == ["acc-a"]


@pytest.mark.parametrize(
    "patch",
    [
        {"title": "x" * 121},
        {"description": "x" * 5001},
        {"required_skills": ["s"] * 16},
        {"required_skills": ["x" * 51]},
        {"experience_level": "x" * 51},
        {"top_k": 0},
        {"top_k": 51},
    ],
)
def test_match_request_over_job_limits_is_422(card_client, patch):
    # Same bounds as job-service (title 120, description 5000, 15 skills x 50), so one call stays cheap.
    payload = {"title": "python developer", "top_k": 3, **patch}
    assert card_client.post(MATCH_URL, json=payload).status_code == 422


def test_match_request_at_job_limits_is_accepted(card_client):
    payload = {"title": "x" * 120, "description": "y" * 5000, "required_skills": ["z" * 50] * 15, "top_k": 50}
    assert card_client.post(MATCH_URL, json=payload).status_code == 200
