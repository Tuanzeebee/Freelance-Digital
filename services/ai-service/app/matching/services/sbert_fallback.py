"""Multilingual SBERT + FAISS index — the PRIMARY retrieval for Vietnamese queries (ADR-042).

Routing (router.py): English -> BM25; Vietnamese -> this index; MT vi->en -> BM25 only if
this index cannot load. Measured in evaluation/nckh_matching_eval.ipynb: on Vietnamese
queries SBERT beats MT -> BM25 (NDCG@10 0.150 vs 0.093 on 150 machine-translated queries,
p = 0.0003; 0.358 vs 0.277 on 30 hand-written postings) and answers in ~30 ms instead of
~1.2 s of translation. That reverses the older "MT -> BM25 +35%" claim (AI_MATCHING_MODULE.md
muc 1, Notion benchmark), which could not be reproduced on this code.

Encoding: ``paraphrase-multilingual-MiniLM-L12-v2`` maps profiles AND queries
(any language) into the same 384-dim space, L2-normalized so inner product ==
cosine similarity and ``sbert_score`` is bounded [-1, 1].

Scaling: small corpora use exact ``IndexFlatIP`` (no reason to approximate);
above ``ann_threshold`` documents the index switches to HNSW Approximate
Nearest Neighbor (``IndexHNSWFlat``), which keeps search latency in
single-digit milliseconds at millions of vectors at a small recall cost —
measured in evaluation/benchmark.py.

The model (~470MB) loads and the index is built from the BM25 profiles on first use
(``ensure_built``), or at startup with SBERT_WARMUP=1 (production).
"""

from __future__ import annotations

import os
import threading
from collections.abc import Callable
from pathlib import Path

import numpy as np

from app.matching.services.bm25_index import create_profile_text
from app.model_load import MODEL_LOAD_LOCK

_MODEL_NAME = "paraphrase-multilingual-MiniLM-L12-v2"  # 384-dim output
_ENCODE_BATCH_SIZE = 256


def model_source() -> str:
    """The pinned copy in the image (SBERT_MODEL_DIR, artifacts.lock) when it is there, else the
    Hugging Face name: a bundle without the model (ai-artifacts-v2) must not break loading."""
    bundled = os.getenv("SBERT_MODEL_DIR")
    return bundled if bundled and Path(bundled, "modules.json").is_file() else _MODEL_NAME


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
        # First Vietnamese query and the startup warm-up must not both encode the corpus.
        self._build_once = threading.Lock()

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
            with MODEL_LOAD_LOCK:
                if self._model is None:
                    from sentence_transformers import SentenceTransformer  # heavy, lazy

                    self._model = SentenceTransformer(model_source())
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

    def ensure_built(self, profiles: Callable[[], list[dict]]) -> None:
        """Build from ``profiles()`` (the live BM25 profiles) unless already built.

        Loads the model even when there are no profiles yet, so a model that cannot load
        fails here and the router falls back to MT -> BM25. Later profile changes reach this
        index through upsert/remove/add_one (router.apply_match_card, /register)."""
        # ponytail: a match card applied while this first build runs is skipped by upsert (not
        # loaded yet) and only lands on the next change of that profile; fine at platform scale
        with self._build_once:
            if not self.loaded:
                self._get_model()
                self.build_index(profiles())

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
