"""Unit tests for MatchingReRanker (muc 6 step 6) — final_score computed by hand."""

from __future__ import annotations

import pytest

from app.matching.services.bm25_index import FreelancerBM25Index
from app.matching.services.reranker import MatchingReRanker


def test_final_score_matches_hand_computation():
    candidates = [
        {
            "id": "a",
            "skills": ["python", "django"],
            "rating": 4.0,
            "completion_rate": 0.9,
            "bm25_score": 10.0,
        },
        {
            "id": "b",
            "skills": ["photoshop"],
            "rating": 5.0,
            "completion_rate": 1.0,
            "bm25_score": 5.0,
        },
    ]
    out = MatchingReRanker().rerank(candidates, ["python", "react"], top_k=2)

    by_id = {c["id"]: c for c in out}
    # a: retrieval_norm=1.0 (max), jaccard {python}/{python,react,django}=1/3,
    #    rating 4/5=0.8, completion 0.9
    expected_a = 0.40 * 1.0 + 0.40 * (1 / 3) + 0.12 * 0.8 + 0.08 * 0.9
    # b: retrieval_norm=0.0 (min), jaccard 0, rating 1.0, completion 1.0
    expected_b = 0.40 * 0.0 + 0.40 * 0.0 + 0.12 * 1.0 + 0.08 * 1.0

    assert by_id["a"]["final_score"] == pytest.approx(expected_a)
    assert by_id["b"]["final_score"] == pytest.approx(expected_b)
    # skill-relevant candidate must outrank the pretty-but-irrelevant one
    assert out[0]["id"] == "a"


def test_invalid_weights_rejected():
    with pytest.raises(ValueError):
        MatchingReRanker(
            weights={
                "retrieval_score": 0.5,
                "skill_match": 0.5,
                "rating": 0.5,
                "completion": 0.5,
            }
        )
    with pytest.raises(ValueError):
        MatchingReRanker(weights={"retrieval_score": 1.0})


def test_explanation_lists_matched_skills():
    candidates = [
        {"id": "a", "skills": ["react", "typescript"], "bm25_score": 3.0},
    ]
    out = MatchingReRanker().rerank(candidates, ["react"], top_k=1)
    explanation = out[0]["explanation"]
    assert explanation["matched_skills"] == ["react"]
    assert "1/1" in explanation["summary"]


def test_single_candidate_degenerate_normalization():
    out = MatchingReRanker().rerank(
        [{"id": "only", "skills": [], "bm25_score": 7.7}], [], top_k=5
    )
    assert out[0]["retrieval_score_norm"] == 1.0


def test_empty_candidates_returns_empty():
    assert MatchingReRanker().rerank([], ["python"], top_k=5) == []


def test_rerank_on_real_bm25_results(real_profiles):
    """End-to-end retrieval->rerank on real data: dirty ratings ('' strings) must not
    crash, and a profile matching the required skills should reach the top-5."""
    index = FreelancerBM25Index()
    index.build_index(real_profiles)

    target = next(p for p in real_profiles if len(p["skills"]) >= 3)
    query = target["title"] + " " + " ".join(target["skills"])

    candidates = index.search(query, top_k=20)
    ranked = MatchingReRanker().rerank(
        candidates, target["skills"], retrieval_score_key="bm25_score", top_k=5
    )

    assert len(ranked) == 5
    assert target["id"] in [c["id"] for c in ranked]
    assert all(0.0 <= c["final_score"] <= 1.0 for c in ranked)


def test_rerank_score_range_clamps():
    candidates = [{"id": "a", "skills": [], "bm25_score": 12.0}, {"id": "b", "skills": [], "bm25_score": 5.0}]
    out = {c["id"]: c for c in MatchingReRanker().rerank(candidates, [], top_k=2, score_range=(0.0, 10.0))}
    assert out["a"]["retrieval_score_norm"] == 1.0
    assert out["b"]["retrieval_score_norm"] == pytest.approx(0.5)
