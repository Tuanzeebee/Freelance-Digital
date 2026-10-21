"""Re-ranking layer: skill Jaccard + rating + completion on top of retrieval.

Weights deliberately put skill overlap ON PAR with the retrieval score (0.40 each,
higher than the original design) because the benchmark showed real relevance is
tightly coupled to skill match — the skill-Jaccard oracle scored NDCG@10 0.915 vs
BM25's 0.210 (AI_MATCHING_MODULE.md muc 5.5).
"""

from __future__ import annotations

_DEFAULT_WEIGHTS = {
    "retrieval_score": 0.40,  # BM25 or SBERT score depending on path, normalized
    "skill_match": 0.40,      # Jaccard overlap with required skills
    "rating": 0.12,           # freelancer rating, /5
    "completion": 0.08,       # completion rate, already 0-1
}


def _to_float(value, default: float = 0.0) -> float:
    """Profiles come from heterogeneous sources; rating may be '' or a string."""
    try:
        return float(value)
    except (TypeError, ValueError):
        return default


def _clamp01(value: float) -> float:
    return min(max(value, 0.0), 1.0)


class MatchingReRanker:
    def __init__(self, weights: dict[str, float] | None = None) -> None:
        self.weights = dict(weights or _DEFAULT_WEIGHTS)
        if set(self.weights) != set(_DEFAULT_WEIGHTS):
            raise ValueError(f"weights must have exactly keys {sorted(_DEFAULT_WEIGHTS)}")
        total = sum(self.weights.values())
        if abs(total - 1.0) > 1e-9:
            raise ValueError(f"weights must sum to 1.0, got {total}")

    def rerank(
        self,
        candidates: list[dict],
        required_skills: list[str],
        retrieval_score_key: str = "bm25_score",
        top_k: int = 5,
        score_range: tuple[float, float] | None = None,
    ) -> list[dict]:
        """Score each retrieval candidate and return the top-``top_k`` by final_score.

        ``retrieval_score_key`` is ``"bm25_score"`` on the BM25 paths and
        ``"sbert_score"`` on the fallback path. BM25 scores are unbounded, so they
        are min-max normalized within this candidate batch before weighting
        (muc 5.5). Degenerate batch (all scores equal) normalizes to 1.0.
        ``score_range`` (lo, hi) replaces the batch min/max, clamped to [0, 1]: /matching/score
        passes the corpus range so a lone candidate is not 1.0 by default.
        """
        if not candidates:
            return []

        raw_scores = [_to_float(c.get(retrieval_score_key)) for c in candidates]
        lo, hi = score_range if score_range else (min(raw_scores), max(raw_scores))
        span = hi - lo

        required = {s.lower().strip() for s in required_skills if s.strip()}

        ranked = []
        for candidate, raw in zip(candidates, raw_scores):
            retrieval_norm = _clamp01((raw - lo) / span) if span > 0 else 1.0

            candidate_skills = {
                str(s).lower().strip() for s in candidate.get("skills") or []
            }
            union = required | candidate_skills
            matched = required & candidate_skills
            skill_jaccard = len(matched) / len(union) if union else 0.0

            rating = _clamp01(_to_float(candidate.get("rating")) / 5.0)
            completion = _clamp01(_to_float(candidate.get("completion_rate")))

            final_score = (
                self.weights["retrieval_score"] * retrieval_norm
                + self.weights["skill_match"] * skill_jaccard
                + self.weights["rating"] * rating
                + self.weights["completion"] * completion
            )

            ranked.append(
                {
                    **candidate,
                    "final_score": final_score,
                    "skill_match_score": skill_jaccard,
                    "retrieval_score_norm": retrieval_norm,
                    "explanation": self._explain_match(
                        matched, required, skill_jaccard, retrieval_norm, rating
                    ),
                }
            )

        ranked.sort(key=lambda c: c["final_score"], reverse=True)
        return ranked[:top_k]

    @staticmethod
    def _explain_match(
        matched: set[str],
        required: set[str],
        skill_jaccard: float,
        retrieval_norm: float,
        rating: float,
    ) -> dict:
        """Human-readable reason the client can display next to each match."""
        if required:
            summary = f"Trùng {len(matched)}/{len(required)} skill yêu cầu"
            if matched:
                summary += ": " + ", ".join(sorted(matched))
        else:
            summary = "Xếp hạng theo mức liên quan nội dung (không có skill yêu cầu)"
        return {
            "summary": summary,
            "matched_skills": sorted(matched),
            "skill_jaccard": round(skill_jaccard, 4),
            "retrieval_score_norm": round(retrieval_norm, 4),
            "rating_norm": round(rating, 4),
        }
