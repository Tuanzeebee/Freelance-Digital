"""job.match_requested -> job.matched (ADR-058): payload mapping, error path, no job text in errors."""

from __future__ import annotations

import json

from app.matching.job_consumer import handle_job_match
from app.matching.schemas import MatchedFreelancer, MatchRequest, MatchResponse

EVENT = {
    "schema_version": 1,
    "event_id": "e1",
    "job_id": "j1",
    "input_hash": "h1",
    "title": "React dev",
    "description": "Build a dashboard",
    "required_skills": ["react"],
    "top_k": 10,
}


def _one(req: MatchRequest) -> MatchResponse:
    assert req.title == "React dev" and req.required_skills == ["react"] and req.top_k == 10
    return MatchResponse(
        retrieval_method="bm25",
        matches=[MatchedFreelancer(id="a", username="alice", final_score=0.9, retrieval_score=3.1,
                                   skill_match_score=1.0, explanation={"matched_skills": ["react"]})],
    )


def test_handle_job_match_returns_ranked_with_same_hash():
    out = handle_job_match(dict(EVENT), rank=_one)
    assert out["schema_version"] == 1 and out["job_id"] == "j1" and out["input_hash"] == "h1"
    assert out["retrieval_method"] == "bm25" and "error" not in out
    assert [m["username"] for m in out["matches"]] == ["alice"]
    json.dumps(out)  # publishable as is


def test_handle_job_match_missing_hash_returns_none():
    assert handle_job_match({**EVENT, "input_hash": ""}, rank=_one) is None
    assert handle_job_match({k: v for k, v in EVENT.items() if k != "job_id"}, rank=_one) is None


def test_handle_job_match_ranker_error_publishes_error_without_text(caplog):
    def boom(req):
        raise RuntimeError("React dev Build a dashboard secret")

    caplog.set_level("DEBUG")
    out = handle_job_match(dict(EVENT), rank=boom)
    assert "secret" not in caplog.text and "j1" in caplog.text
    assert out["error"] == "RuntimeError" and out["matches"] == [] and out["retrieval_method"] is None
    assert out["job_id"] == "j1" and out["input_hash"] == "h1"
    assert "secret" not in json.dumps(out) and "dashboard" not in json.dumps(out)


def test_handle_job_match_invalid_request_is_an_error_result():
    out = handle_job_match({**EVENT, "title": "x" * 121}, rank=_one)  # over MatchRequest bounds
    assert out["error"] == "ValidationError" and out["matches"] == []
