"""SBERT multilingual + FAISS index — FALLBACK ONLY, not the retrieval core.

USE ONLY WHEN: the query is Vietnamese AND the vi->en translator is
unavailable/failed. Never call this for English queries or when MT works —
the benchmark (AI_MATCHING_MODULE.md muc 1) measured BM25 beating SBERT on
skill-overlap relevance (NDCG@10 0.210 vs 0.127), and MT->BM25 beating
multilingual SBERT even on Vietnamese (+35% relative).

Why it exists at all: multilingual SBERT is the only method that survives
*direct* Vietnamese queries (BM25 collapses -96% without token overlap), so it
is the safety net when translation is down.

Encoding: ``paraphrase-multilingual-MiniLM-L12-v2`` maps profiles AND queries
(any language) into the same 384-dim space, L2-normalized so inner product ==
cosine similarity and ``sbert_score`` is bounded [-1, 1].

Scaling: small corpora use exact ``IndexFlatIP`` (no reason to approximate);
above ``ann_threshold`` documents the index switches to HNSW Approximate
Nearest Neighbor (``IndexHNSWFlat``), which keeps search latency in
single-digit milliseconds at millions of vectors at a small recall cost —
measured in evaluation/benchmark.py.

The model (~470MB) and FAISS index are lazy-loaded on first use to keep service
startup RAM low (muc 7) — this path should be rare.
"""

from __future__ import annotations

import threading

import numpy as np

from app.matching.services.bm25_index import create_profile_text

_MODEL_NAME = "paraphrase-multilingual-MiniLM-L12-v2"  # 384-dim output
_ENCODE_BATCH_SIZE = 256


class SBERTFallbackIndex:
    """FAISS index (exact or HNSW-ANN) over multilingual SBERT embeddings.

    ``ann_threshold``: corpus size at which to switch from exact IndexFlatIP to
    HNSW ANN. ``hnsw_m`` / ``ef_construction`` trade build time & RAM for recall;
    ``ef_search`` trades query latency for recall and can be tuned per instance.
    """

    def __init__(
        self,
        ann_threshold: int = 10_000,
        hnsw_m: int = 32,
        ef_construction: int = 100,
        ef_search: int = 64,
    ) -> None:
        self.ann_threshold = ann_threshold
        self.hnsw_m = hnsw_m
        self.ef_construction = ef_construction
        self.ef_search = ef_search
        self._model = None
        # (profiles, faiss index) swapped as one tuple so lock-free search() never pairs
        # a new index with old profiles (or vice versa).
        self._state: tuple[list[dict], object | None] = ([], None)
        self._lock = threading.Lock()

    @property
    def freelancer_data(self) -> list[dict]:
        return self._state[0]

    @property
    def _index(self):
        return self._state[1]

    def __len__(self) -> int:
        return len(self._state[0])

    @property
    def loaded(self) -> bool:
        return self._index is not None

    @property
    def index_kind(self) -> str:
        """"flat" (exact), "hnsw" (ANN), or "none" if not built yet."""
        if self._index is None:
            return "none"
        import faiss

        return "hnsw" if isinstance(self._index, faiss.IndexHNSWFlat) else "flat"

    def _get_model(self):
        if self._model is None:
            from sentence_transformers import SentenceTransformer  # heavy, lazy

            self._model = SentenceTransformer(_MODEL_NAME)
        return self._model

    def _encode(self, texts: list[str]) -> np.ndarray:
        embeddings = self._get_model().encode(
            texts,
            batch_size=_ENCODE_BATCH_SIZE,
            normalize_embeddings=True,
            show_progress_bar=False,
        )
        return np.asarray(embeddings, dtype=np.float32)

    def _make_index(self, dim: int, corpus_size: int):
        import faiss

        if corpus_size <= self.ann_threshold:
            return faiss.IndexFlatIP(dim)
        index = faiss.IndexHNSWFlat(dim, self.hnsw_m, faiss.METRIC_INNER_PRODUCT)
        index.hnsw.efConstruction = self.ef_construction
        return index

    def build_index(self, freelancers: list[dict]) -> None:
        with self._lock:
            data = list(freelancers)
            if not data:
                self._state = ([], None)
                return
            embeddings = self._encode([create_profile_text(p) for p in data])
            index = self._make_index(embeddings.shape[1], len(data))
            index.add(embeddings)  # build first ...
            self._state = (data, index)  # ... then swap atomically

    def add_one(self, profile: dict) -> None:
        """Both FlatIP and HNSW support incremental add natively (unlike rank_bm25).

        Note: an index built as exact stays exact even if adds push it past
        ann_threshold — switching types requires a rebuild via build_index().
        """
        if not self.loaded:
            self.build_index([profile])
            return
        with self._lock:
            data, index = self._state
            index.add(self._encode([create_profile_text(profile)]))
            self._state = (data + [profile], index)  # search() ignores ids >= len(data)

    def upsert(self, profile: dict) -> None:
        """Replace/append by id, then re-embed (FAISS has no cheap delete). Only when loaded."""
        if not self.loaded:
            return
        self.build_index(
            [p for p in self.freelancer_data if p.get("id") != profile.get("id")] + [profile]
        )

    def remove(self, profile_id: str) -> bool:
        if not self.loaded:
            return False
        kept = [p for p in self.freelancer_data if p.get("id") != profile_id]
        if len(kept) == len(self.freelancer_data):
            return False
        self.build_index(kept)
        return True

    def search(self, query_text: str, top_k: int) -> list[dict]:
        """Query in ANY language (multilingual model) -> top-k with ``sbert_score``."""
        if not self.loaded or top_k <= 0:
            return []
        import faiss

        data, index = self._state  # one snapshot for the whole call
        if index is None:
            return []
        if isinstance(index, faiss.IndexHNSWFlat):
            index.hnsw.efSearch = max(self.ef_search, top_k)
        query_vec = self._encode([query_text])
        scores, indices = index.search(query_vec, min(top_k, len(data)))
        return [
            {**data[i], "sbert_score": float(s)}
            for s, i in zip(scores[0], indices[0])
            if 0 <= i < len(data)
        ]
