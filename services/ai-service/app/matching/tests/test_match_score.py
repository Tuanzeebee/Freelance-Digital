"""POST /matching/score: fit score of a given list of freelancers (spec 2026-10-20-dot1 D6).

The retrieval part is divided by the best BM25 score of the query over the WHOLE index, never
min-maxed inside the batch, so a lone applicant is not 100% by default.
"""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

import app.matching.router as matching_router
from app.matching.services.bm25_index import FreelancerBM25Index
from app.matching.services.translator import TranslationError
from main import app

SCORE_URL = "/api/v1/matching/score"
JOB = {"title": "zzqxfigma zzqxwebflow landing", "required_skills": ["zzqxfigma", "zzqxwebflow"]}


def _card(account_id: str, headline: str, skills: list[str]) -> dict:
    return {"account_id": account_id, "username": account_id, "display_name": account_id, "avatar_url": "",
            "headline": headline, "bio": "", "skills": skills, "rating": 4.0, "rating_count": 1, "active": True}


@pytest.fixture()
def score_client(tmp_path, monkeypatch):
    monkeypatch.setattr(matching_router, "_bm25_index", FreelancerBM25Index())
    monkeypatch.setattr(matching_router, "_INDEX_PATH", tmp_path / "bm25.pkl")
    for card in (
        _card("strong", "zzqxfigma zzqxwebflow landing designer", ["zzqxfigma", "zzqxwebflow"]),
        _card("weak", "zzqxfigma illustrator", ["zzqxfigma"]),
        _card("other-1", "zzqxgolang engineer", ["zzqxgolang"]),
        _card("other-2", "zzqxrust developer", ["zzqxrust"]),
        _card("other-3", "zzqxsql analyst", ["zzqxsql"]),
    ):
        matching_router.apply_match_card(card)
    with TestClient(app) as c:
        yield c


def _scores(client, ids, job=JOB):
    resp = client.post(SCORE_URL, json={**job, "freelancer_ids": ids})
    assert resp.status_code == 200, resp.text
    return resp.json()


def test_score_single_applicant_not_full_retrieval(score_client):
    pair = {s["id"]: s for s in _scores(score_client, ["strong", "weak"])["scores"]}
    alone = _scores(score_client, ["weak"])["scores"][0]
    assert alone["score"] == pytest.approx(pair["weak"]["score"])
    assert alone["score"] < pair["strong"]["score"]
    assert 0 < alone["score"] < 1


def test_score_keeps_request_order(score_client):
    body = _scores(score_client, ["weak", "strong"])
    assert body["retrieval_method"] == "bm25"
    assert [s["id"] for s in body["scores"]] == ["weak", "strong"]
    assert body["scores"][1]["matched_skills"] == ["zzqxfigma", "zzqxwebflow"]
    assert body["scores"][1]["summary"].startswith("Trùng 2/2")


def test_score_unknown_id_not_indexed(score_client):
    s = _scores(score_client, ["ghost", "weak"])["scores"]
    assert s[0] == {"id": "ghost", "indexed": False, "score": None, "matched_skills": [], "summary": ""}
    assert s[1]["indexed"] is True


def test_score_no_shared_term_has_no_retrieval_part(score_client):
    s = _scores(score_client, ["other-1"])["scores"][0]
    # no skill, no term in common: only the rating weight (0.12 x 4/5) is left
    assert s["score"] == pytest.approx(0.12 * 0.8)


def test_score_translator_down_skills_only(score_client, monkeypatch):
    def failing_translate(text):
        raise TranslationError("MT service offline")

    monkeypatch.setattr(matching_router._translator, "translate_vi_to_en", failing_translate)
    body = _scores(score_client, ["strong", "other-1"],
                   {"title": "Cần thiết kế trang landing bằng zzqxfigma", "required_skills": ["zzqxfigma", "zzqxwebflow"]})
    assert body["retrieval_method"] == "skills_only"
    strong, other = body["scores"]
    assert strong["score"] > other["score"] > 0


@pytest.mark.parametrize("ids", [[], [f"id-{i}" for i in range(51)]])
def test_score_rejects_bad_id_count(score_client, ids):
    assert score_client.post(SCORE_URL, json={**JOB, "freelancer_ids": ids}).status_code == 422
