"""Stage 1 retrieval: hybrid MinHash-LSH + inverted fingerprint index (spec §5).

Spec §5 allows "MinHash-LSH (datasketch) HOẶC inverted index fingerprint→doc".
We use BOTH and take the union, because each alone fails a measured case
(train-split diagnosis, test untouched):
  - jaccard-LSH misses partial reuse — a copied function inside a larger file
    has high containment but low whole-file Jaccard (SOCO);
  - either ranking alone loses the labeled mate in crowded corpora where ~65
    near-duplicates outrank it (IR-Plag).
Candidates are ranked by max(exact containment, estimated Jaccard).

Reproducibility (§9): MinHash uses the fixed config seed; the inverted index
and all rankings are deterministic (sorted tie-breaks, blake2b fingerprints).
"""
from __future__ import annotations

import pickle
from collections import Counter
from pathlib import Path

from datasketch import MinHash, MinHashLSH

from src import config


def _minhash(fingerprints: set[int]) -> MinHash:
    m = MinHash(num_perm=config.MINHASH_NUM_PERM, seed=config.MINHASH_SEED)
    m.update_batch([h.to_bytes(8, "big") for h in fingerprints])
    return m


class FingerprintLSH:
    """add(doc_id, fingerprints) / query(fingerprints) -> ranked candidates."""

    def __init__(self, threshold: float = config.LSH_THRESHOLD) -> None:
        self.lsh = MinHashLSH(threshold=threshold, num_perm=config.MINHASH_NUM_PERM)
        self.minhashes: dict[str, MinHash] = {}
        self.posting: dict[int, list[str]] = {}
        self.sizes: dict[str, int] = {}
        # per-doc fingerprint sets: lets Stage 2 compute EXACT winnow-Jaccard
        # for every candidate without re-normalizing/re-winnowing the doc
        self.fps: dict[str, frozenset[int]] = {}

    def add(self, doc_id: str, fingerprints: set[int]) -> None:
        if not fingerprints or doc_id in self.minhashes:
            return
        m = _minhash(fingerprints)
        self.minhashes[doc_id] = m
        self.lsh.insert(doc_id, m)
        self.sizes[doc_id] = len(fingerprints)
        self.fps[doc_id] = frozenset(fingerprints)
        for h in fingerprints:
            self.posting.setdefault(h, []).append(doc_id)

    def query(
        self,
        fingerprints: set[int],
        top_k: int = config.TOP_K,
        exclude: str | None = None,
        use_lsh: bool = True,
    ) -> list[tuple[str, float]]:
        """-> [(doc_id, retrieval_score)] sorted desc, at most top_k.

        retrieval_score = max(containment, estimated Jaccard) in [0, 1].
        `use_lsh=False` skips the MinHash pass — for huge queries whole-file
        Jaccard is ~0 by construction, so LSH can only return noise while the
        MinHash of a million-fingerprint set costs real time.
        """
        if not fingerprints:
            return []
        scores: dict[str, float] = {}

        # inverted index: exact shared-fingerprint counts -> containment
        shared: Counter[str] = Counter()
        for h in fingerprints:
            for doc_id in self.posting.get(h, ()):
                if doc_id != exclude:
                    shared[doc_id] += 1
        for doc_id, n in shared.items():
            scores[doc_id] = n / min(len(fingerprints), self.sizes[doc_id])

        if use_lsh:
            # MinHash-LSH: estimated whole-file Jaccard
            m = _minhash(fingerprints)
            for doc_id in self.lsh.query(m):
                if doc_id == exclude:
                    continue
                est = self.minhashes[doc_id].jaccard(m)
                if est > scores.get(doc_id, 0.0):
                    scores[doc_id] = est

        ranked = sorted(scores.items(), key=lambda x: (-x[1], x[0]))
        return ranked[:top_k]

    def __len__(self) -> int:
        return len(self.minhashes)

    def save(self, path: Path) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        with open(path, "wb") as fh:
            pickle.dump(self, fh)

    @staticmethod
    def load(path: Path) -> "FingerprintLSH":
        with open(path, "rb") as fh:
            return pickle.load(fh)
