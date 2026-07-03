"""Unit tests for SBERTFallbackIndex ANN behavior.

Real FAISS, FAKE encoder: `_encode` is stubbed with a deterministic per-text
random unit vector, so index mechanics (flat vs HNSW selection, search, add_one)
are tested without downloading the 470MB model. Semantic quality of the real
model is measured separately in evaluation/benchmark.py.
"""

from __future__ import annotations

import hashlib

import numpy as np
import pytest

pytest.importorskip("faiss")

from app.matching.services.bm25_index import create_profile_text
from app.matching.services.sbert_fallback import SBERTFallbackIndex


def _fake_encode(texts: list[str]) -> np.ndarray:
    """Deterministic unit vector per text — identical text => identical vector."""
    out = []
    for text in texts:
        seed = int.from_bytes(hashlib.sha256(text.encode()).digest()[:4], "big")
        vec = np.random.default_rng(seed).standard_normal(384).astype(np.float32)
        out.append(vec / np.linalg.norm(vec))
    return np.stack(out)


def _profiles(n: int) -> list[dict]:
    return [
        {"id": f"p{i}", "title": f"specialist number {i}", "skills": [f"skill{i}"]}
        for i in range(n)
    ]


@pytest.fixture()
def index() -> SBERTFallbackIndex:
    idx = SBERTFallbackIndex(ann_threshold=50)
    idx._encode = _fake_encode
    return idx


def test_small_corpus_uses_exact_flat_index(index):
    index.build_index(_profiles(10))
    assert index.index_kind == "flat"


def test_large_corpus_switches_to_hnsw_ann(index):
    index.build_index(_profiles(200))
    assert index.index_kind == "hnsw"


@pytest.mark.parametrize("n", [10, 200])  # exercises both flat and hnsw
def test_search_finds_exact_match_first(index, n):
    profiles = _profiles(n)
    index.build_index(profiles)
    # query text == profile text => identical vector => similarity 1.0
    query = create_profile_text(profiles[7])
    results = index.search(query, top_k=3)
    assert results[0]["id"] == "p7"
    assert results[0]["sbert_score"] == pytest.approx(1.0, abs=1e-5)


def test_add_one_incremental_on_hnsw(index):
    index.build_index(_profiles(200))
    new = {"id": "new-1", "title": "unique zzqx specialist", "skills": ["zzqx"]}
    index.add_one(new)
    assert len(index) == 201
    results = index.search(create_profile_text(new), top_k=1)
    assert results[0]["id"] == "new-1"


def test_unloaded_index_returns_empty(index):
    assert index.search("anything", top_k=5) == []
    assert index.index_kind == "none"
