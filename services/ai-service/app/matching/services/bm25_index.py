"""BM25 retrieval index over freelancer profiles — the CORE of AI matching.

Why BM25 and not dense embeddings (SBERT/FAISS)? The original design doc proposed
SBERT dense retrieval, but a real benchmark (105k Upwork jobs, 150 queries, qrels by
skill-overlap) measured BM25 *beating* SBERT (NDCG@10 0.210 vs 0.127). "Negative
result has value": we don't assume deep model = better, we measure. BM25 is therefore
the core; SBERT is only a fallback when vi->en translation is unavailable. See
AI_MATCHING_MODULE.md muc 1 and muc 7 before changing this.
"""

from __future__ import annotations

import os
import pickle
import re
import threading
from pathlib import Path

import numpy as np
from rank_bm25 import BM25Okapi

_TOKEN_RE = re.compile(r"[a-z0-9]+")


def _tokenize(text: str) -> list[str]:
    """Lowercase and split on non-alphanumeric runs. Empty tokens dropped."""
    return _TOKEN_RE.findall(text.lower())


def create_profile_text(profile: dict) -> str:
    """Concatenate profile fields into one retrieval document.

    Skills and title go FIRST so their tokens carry more weight — BM25 is purely
    term-frequency based, and leading, repeated skill terms raise their TF. Fields
    are optional (profiles are heterogeneous) and skills may be a list or a string.
    Shared with the SBERT fallback index so both paths embed the same text.
    """
    skills = profile.get("skills", "")
    if isinstance(skills, (list, tuple)):
        skills = " ".join(str(s) for s in skills)

    parts = [
        str(profile.get("title", "")),
        str(skills),
        str(profile.get("specializations", "")),
        str(profile.get("bio", "")),
    ]
    return " ".join(p for p in parts if p)


# English function words: every prose description shares them with every bio, so they
# say nothing about relevance. BM25 itself still sees them; they only gate shares_a_term.
# Deliberately not sklearn's ENGLISH_STOP_WORDS: it holds skill words ("go", "system", "front").
# ponytail: fixed list; a relevance threshold on the rerank score if matches still look noisy
_FUNCTION_WORDS = frozenset(
    [
        "a", "an", "the", "and", "or", "of", "in", "on", "for", "to", "with", "at", "by", "from",
        "is", "are", "be", "as", "our", "we", "you", "your", "i", "my", "will", "can", "this", "that",
    ]
)


def shares_a_term(query_text_en: str, profile: dict) -> bool:
    """True when the profile's retrieval text holds at least one query token that is not
    a function word.

    BM25Okapi's score is not that signal: a profile sharing nothing scores exactly 0,
    but on a tiny index a shared term's IDF is also <= 0 (one card scores negative)."""
    terms = set(_tokenize(query_text_en)) - _FUNCTION_WORDS
    return not terms.isdisjoint(_tokenize(create_profile_text(profile)))


class FreelancerBM25Index:
    """In-process BM25Okapi index over freelancer profiles.

    Retrieval only — re-ranking (skill Jaccard + rating + completion) is a separate
    layer (reranker.py, later step). Query text is expected to already be English;
    Vietnamese queries are translated upstream by the language/translation layer.
    """

    def __init__(self, k1: float = 1.5, b: float = 0.75) -> None:
        self.k1 = k1
        self.b = b
        # (profiles, bm25) published together as ONE tuple: search() is lock-free, so it
        # must never see profiles from one build paired with scores from another.
        self._state: tuple[list[dict], BM25Okapi | None] = ([], None)
        # rank_bm25 rebuilds the whole index on every write (no native incremental
        # add), so serialize writes to avoid a torn index under concurrent add_one.
        self._lock = threading.Lock()

    @property
    def freelancer_data(self) -> list[dict]:
        return self._state[0]

    def __len__(self) -> int:
        return len(self._state[0])

    def build_index(self, freelancers: list[dict]) -> None:
        """(Re)build the index from a full list of profiles."""
        with self._lock:
            self._build_locked(list(freelancers))

    def _build_locked(self, freelancers: list[dict]) -> None:
        bm25 = None
        if freelancers:
            corpus = [_tokenize(create_profile_text(p)) for p in freelancers]
            bm25 = BM25Okapi(corpus, k1=self.k1, b=self.b)  # build first ...
        self._state = (freelancers, bm25)  # ... then swap atomically

    def add_one(self, profile: dict) -> None:
        """Add a single profile. rank_bm25 has no incremental add, so we rebuild the
        whole index (fine for modest datasets; switch to Elasticsearch/OpenSearch if a
        true incremental index is needed — see muc 5.3 TODO)."""
        with self._lock:
            self._build_locked(self.freelancer_data + [profile])

    def upsert(self, profile: dict) -> None:
        """Replace the profile with the same ``id`` (or append), rebuilding under the lock."""
        with self._lock:
            kept = [p for p in self.freelancer_data if p.get("id") != profile.get("id")]
            self._build_locked(kept + [profile])

    def remove(self, profile_id: str) -> bool:
        """Drop the profile with this id. Unknown id -> False (no-op)."""
        with self._lock:
            kept = [p for p in self.freelancer_data if p.get("id") != profile_id]
            if len(kept) == len(self.freelancer_data):
                return False
            self._build_locked(kept)
            return True

    def search(self, query_text_en: str, top_k: int) -> list[dict]:
        """Return the top-``top_k`` profiles for an English query, each annotated with
        ``bm25_score``. Empty index or empty query -> ``[]``."""
        data, bm25 = self._state  # one snapshot for the whole call
        if bm25 is None or top_k <= 0:
            return []
        query_tokens = _tokenize(query_text_en)
        if not query_tokens:
            return []
        scores = bm25.get_scores(query_tokens)
        top_idx = np.argsort(scores)[::-1][:top_k]
        return [
            {**data[i], "bm25_score": float(scores[i])}
            for i in top_idx
        ]

    def get(self, profile_id: str) -> dict | None:
        """The indexed profile with this id, or None."""
        return next((p for p in self._state[0] if p.get("id") == profile_id), None)

    def scores_for(self, query_text_en: str, ids: list[str]) -> tuple[dict[str, float], float]:
        """Raw BM25 scores of the given ids that are indexed, and the best score of the query over
        the whole index (what /matching/score divides by). Empty index or query -> ({}, 0.0)."""
        data, bm25 = self._state
        query_tokens = _tokenize(query_text_en)
        if bm25 is None or not query_tokens:
            return {}, 0.0
        scores = bm25.get_scores(query_tokens)
        wanted = set(ids)
        found = {p["id"]: float(scores[i]) for i, p in enumerate(data) if p.get("id") in wanted}
        return found, float(np.max(scores))

    def save(self, path: str | Path) -> None:
        """Persist index state so a restart doesn't lose data (muc 7). BM25Okapi
        pickles directly."""
        with self._lock:
            data, bm25 = self._state
            payload = {"k1": self.k1, "b": self.b, "freelancer_data": data, "bm25": bm25}
        path = Path(path)
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix(".tmp")
        with tmp.open("wb") as f:
            pickle.dump(payload, f)
        os.replace(tmp, path)  # atomic: a crash mid-write never leaves a torn pickle

    @classmethod
    def load(cls, path: str | Path) -> FreelancerBM25Index:
        with Path(path).open("rb") as f:
            payload = pickle.load(f)
        index = cls(k1=payload["k1"], b=payload["b"])
        index._state = (payload["freelancer_data"], payload["bm25"])
        return index
