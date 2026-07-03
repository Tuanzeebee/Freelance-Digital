"""Tests for the metric functions feeding the research report — hand-verified."""

from __future__ import annotations

import pytest

pytest.importorskip("sklearn")

from app.matching.evaluation.benchmark import build_qrels, fuse_hybrid
from app.matching.evaluation.evaluate import (
    ndcg_at_k,
    precision_at_k,
    reciprocal_rank,
)

GRADES = {"a": 2, "b": 1, "c": 1}  # 3 relevant docs


def test_precision_at_k_hand_computed():
    ranked = ["a", "x", "b", "y", "c"]
    assert precision_at_k(ranked, GRADES, 1) == 1.0        # a relevant
    assert precision_at_k(ranked, GRADES, 3) == pytest.approx(2 / 3)
    assert precision_at_k(ranked, GRADES, 5) == pytest.approx(3 / 5)


def test_reciprocal_rank():
    assert reciprocal_rank(["x", "y", "a"], GRADES) == pytest.approx(1 / 3)
    assert reciprocal_rank(["a"], GRADES) == 1.0
    assert reciprocal_rank(["x", "y"], GRADES) == 0.0


def test_ndcg_perfect_ranking_is_one():
    # all relevant docs retrieved, in ideal grade order
    assert ndcg_at_k(["a", "b", "c"], GRADES, 10) == pytest.approx(1.0)


def test_ndcg_penalizes_unretrieved_relevant_docs():
    # only 1 of 3 relevant retrieved — ideal DCG must count the missing ones,
    # so score is well below 1 (this is the flaw in naive top-k-only NDCG)
    score = ndcg_at_k(["a", "x", "y"], GRADES, 10)
    assert 0.0 < score < 0.8


def test_ndcg_no_relevant_is_zero():
    assert ndcg_at_k(["x", "y"], {"a": 0}, 10) == 0.0


def test_build_qrels_grades_by_jaccard():
    corpus = [
        {"id": "exact", "skills": ["python", "django", "api"]},                # J=1.0    -> 2
        {"id": "half", "skills": ["python", "django", "api",
                                  "aws", "docker", "gcp"]},                    # J=3/6    -> 2
        {"id": "third", "skills": ["python", "django", "api", "aws", "gcp",
                                   "docker", "k8s", "terraform", "ansible"]},  # J=3/9    -> 1
        {"id": "low", "skills": ["python", "react", "css",
                                 "html", "js", "ts"]},                         # J=1/8    -> 0
    ]
    job = {"id": "q1", "skills": ["python", "django", "api"]}
    kept, qrels = build_qrels(corpus, [job], num_queries=1)

    assert kept and kept[0]["id"] == "q1"  # 3 relevant docs -> query kept
    grades = qrels["q1"]
    assert grades == {"exact": 2, "half": 2, "third": 1}


def test_build_qrels_drops_queries_with_too_few_relevant():
    corpus = [
        {"id": "exact", "skills": ["python", "django", "api"]},
        {"id": "none", "skills": ["photoshop"]},
    ]
    job = {"id": "q1", "skills": ["python", "django", "api"]}
    kept, qrels = build_qrels(corpus, [job], num_queries=1)
    assert kept == [] and qrels == {}  # only 1 relevant < MIN_RELEVANT_PER_QUERY


def test_fuse_hybrid_rewards_agreement():
    bm25_run = {"q": [("a", 10.0), ("b", 5.0), ("c", 1.0)]}
    sbert_run = {"q": [("b", 0.9), ("a", 0.8), ("d", 0.1)]}
    fused = fuse_hybrid(bm25_run, sbert_run, alpha=0.5)["q"]
    # a: 0.5*1.0 + 0.5*(0.7/0.8)=0.9375 ; b: 0.5*(4/9)+0.5*1.0=0.722
    # c: 0.5*0+0.5*0=0 ; d: 0+0
    assert fused[0] == "a"
    assert fused[1] == "b"
    assert set(fused[2:]) == {"c", "d"}
