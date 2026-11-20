"""Matching API — routing flow (ADR-042, measured in evaluation/nckh_matching_eval.ipynb).

    Query EN -> BM25 -> re-rank
    Query VI -> multilingual SBERT -> re-rank
               (SBERT cannot load -> MT vi->en -> BM25 -> re-rank
                MT fails too      -> BM25 on the raw text, which still matches the English
                                     tech terms Vietnamese postings keep: "React", "SEO")

Mounted at /api/v1/matching (repo convention; the spec's /api/v1/ai/* prefix maps here).
"""

from __future__ import annotations

import logging
import os
from pathlib import Path

from fastapi import APIRouter

from app.matching.schemas import (
    FreelancerProfile,
    FreelancerScore,
    MatchedFreelancer,
    MatchingHealth,
    MatchRequest,
    MatchResponse,
    RegisterResponse,
    ScoreRequest,
    ScoreResponse,
)
from app.matching.services.bm25_index import FreelancerBM25Index, shares_a_term
from app.matching.services.language_router import detect_language
from app.matching.services.reranker import MatchingReRanker
from app.matching.services.result_cache import TTLCache
from app.matching.services.sbert_fallback import SBERTFallbackIndex
from app.matching.services.translator import TranslationError, Translator

router = APIRouter()

# Retrieve wide, then re-rank down to the requested top_k (muc 5.6: top-20 -> top-5).
_RETRIEVE_K = 20

# ai-service/models/ — model & index cache dir (gitignored), see scripts/build_index.py
_INDEX_PATH = Path(
    os.getenv(
        "BM25_INDEX_PATH",
        Path(__file__).resolve().parents[2] / "models" / "bm25_index.pkl",
    )
)


def _load_bm25_index() -> FreelancerBM25Index:
    """Restore the persisted index on startup so a restart doesn't lose data (muc 7).

    Build + save it offline first — see app/matching/README.md. A corrupt/missing
    pickle just means starting empty.
    """
    if _INDEX_PATH.exists():
        try:
            return FreelancerBM25Index.load(_INDEX_PATH)
        except Exception:
            logging.getLogger(__name__).warning(
                "BM25 index %s unreadable — starting empty", _INDEX_PATH, exc_info=True
            )
    return FreelancerBM25Index()


# Module-level singletons (one process-wide index/model set).
_bm25_index = _load_bm25_index()
_translator = Translator()
_sbert_fallback = SBERTFallbackIndex()  # Vietnamese core; built from the BM25 profiles on first use
_reranker = MatchingReRanker()

# ADR-057: the same job text is matched again on every reload, and /score translates every
# Vietnamese job. Matches are dropped whenever the index changes (apply_match_card,
# register_freelancer); TTL is only a safety net. Translations do not depend on the index.
# Keys hold job text: never log them (confidential jobs, ADR-012).
_match_cache = TTLCache(maxsize=512, ttl=600)
_translate_cache = TTLCache(maxsize=2048, ttl=86400)


def _translate(text: str) -> str:
    """vi->en through _translate_cache. TranslationError propagates and is not cached."""
    cached = _translate_cache.get(text)
    if cached is None:
        cached = _translator.translate_vi_to_en(text)
        _translate_cache.set(text, cached)
    return cached


def _rating(value) -> float:
    try:
        return float(value)
    except (TypeError, ValueError):
        return 0.0  # Upwork-derived rows carry '' ratings


def card_to_profile(card: dict) -> dict:
    """profile.match_card -> index profile. Skills stay a list; order is irrelevant."""
    return {
        "id": card["account_id"],
        "title": card.get("headline") or card.get("display_name") or "",
        "skills": list(card.get("skills") or []),
        "bio": card.get("bio") or "",
        "specializations": "",
        "rating": _rating(card.get("rating")),
        "completion_rate": 0.0,
        "username": card.get("username") or "",
        "display_name": card.get("display_name") or "",
        "avatar_url": card.get("avatar_url") or "",
    }


def apply_match_card(card: dict) -> None:
    """Idempotent upsert/remove of one freelancer card, persisted after every write.
    Blocking (CPU rebuild + pickle) -- the consumer calls it via asyncio.to_thread."""
    # ponytail: full BM25 rebuild + full pickle save per card (O(N) each, O(N^2) for a backfill); batch/debounce saves or move to an incremental index (OpenSearch) when profiles grow
    if card.get("active"):
        profile = card_to_profile(card)
        _bm25_index.upsert(profile)
        _sbert_fallback.upsert(profile)  # no-op unless the fallback is already loaded
    else:
        _bm25_index.remove(card["account_id"])
        _sbert_fallback.remove(card["account_id"])
    _match_cache.clear()
    _bm25_index.save(_INDEX_PATH)


def _sbert_search(text: str) -> list[dict] | None:
    """Top candidates from the multilingual index, or None when it cannot load (no model,
    no sentence-transformers/faiss) so the caller falls back to MT -> BM25."""
    try:
        _sbert_fallback.ensure_built(lambda: _bm25_index.freelancer_data)
        return _sbert_fallback.search(text, _RETRIEVE_K)
    except Exception:
        logging.getLogger(__name__).warning("SBERT unavailable; falling back to vi->en", exc_info=True)
        return None


def warm_sbert() -> None:
    """Load the model and embed the live profiles before traffic (SBERT_WARMUP=1): a cold
    load plus a full encode takes longer than the web proxy waits. Failure is only logged;
    requests retry and fall back to MT -> BM25."""
    if _sbert_search("warm-up") is None:
        logging.getLogger(__name__).warning("SBERT warm-up failed; Vietnamese queries use vi->en")


@router.post("/match", response_model=MatchResponse)
def match(req: MatchRequest) -> MatchResponse:
    job_text = " ".join(
        part for part in (req.title, req.description, " ".join(req.required_skills)) if part
    )
    key = (job_text, tuple(req.required_skills), req.top_k)  # skills also rerank
    cached = _match_cache.get(key)
    if cached is not None:
        return cached
    resp = _match(job_text, req)
    _match_cache.set(key, resp)
    return resp


def _match(job_text: str, req: MatchRequest) -> MatchResponse:
    candidates: list[dict] | None = None
    query, method = job_text, "bm25"
    if detect_language(job_text) == "vi":
        candidates = _sbert_search(job_text)
        if candidates is not None:
            method, score_key = "sbert", "sbert_score"
        else:
            try:
                query, method = _translate(job_text), "bm25_translated"
            except TranslationError:
                logging.getLogger(__name__).warning("SBERT and vi->en both unavailable; BM25 on the raw text")

    if candidates is None:
        # BM25 returns its top-k even when nothing matched; a freelancer sharing no
        # term with the job is no match (the reranker would still show a lone one
        # at retrieval_norm 1.0). SBERT similarity has no such zero, so only here.
        candidates = [c for c in _bm25_index.search(query, _RETRIEVE_K) if shares_a_term(query, c)]
        score_key = "bm25_score"

    ranked = _reranker.rerank(
        candidates, req.required_skills, retrieval_score_key=score_key, top_k=req.top_k
    )

    return MatchResponse(
        retrieval_method=method,
        matches=[
            MatchedFreelancer(
                id=str(c.get("id", "")),
                title=str(c.get("title", "")),
                skills=[str(s) for s in c.get("skills") or []],
                final_score=c["final_score"],
                retrieval_score=float(c.get(score_key, 0.0)),
                skill_match_score=c["skill_match_score"],
                explanation=c["explanation"],
                username=str(c.get("username", "")),
                display_name=str(c.get("display_name", "")),
                avatar_url=str(c.get("avatar_url", "")),
                rating=_rating(c.get("rating")),
            )
            for c in ranked
        ],
    )


@router.post("/score", response_model=ScoreResponse)
def score(req: ScoreRequest) -> ScoreResponse:
    """Fit score of the given freelancers against a job (spec 2026-10-20-dot1 D6), in request order.

    Same weights as /match. The content part is the freelancer's BM25 score over the best score of
    the query on the whole index (not min-maxed in the batch); no shared term counts 0, and a tiny
    index whose best score is <= 0 counts a shared term as 1.0. If vi->en fails, it is 0 for everyone.
    """
    job_text = " ".join(
        part for part in (req.title, req.description, " ".join(req.required_skills)) if part
    )
    query: str | None
    if detect_language(job_text) == "en":
        query, method = job_text, "bm25"
    else:
        try:
            query, method = _translate(job_text), "bm25_translated"
        except TranslationError:
            query, method = None, "skills_only"

    raw, best = _bm25_index.scores_for(query, req.freelancer_ids) if query else ({}, 0.0)
    candidates = []
    for fid in dict.fromkeys(req.freelancer_ids):
        profile = _bm25_index.get(fid)
        if profile is None:
            continue
        if query is None or not shares_a_term(query, profile):
            norm = 0.0
        else:
            norm = raw.get(fid, 0.0) / best if best > 0 else 1.0
        candidates.append({**profile, "retrieval_norm": norm})
    ranked = _reranker.rerank(
        candidates, req.required_skills, retrieval_score_key="retrieval_norm",
        top_k=len(candidates), score_range=(0.0, 1.0),
    )
    by_id = {c["id"]: c for c in ranked}
    return ScoreResponse(
        retrieval_method=method,
        scores=[
            FreelancerScore(
                id=fid,
                indexed=fid in by_id,
                score=by_id[fid]["final_score"] if fid in by_id else None,
                matched_skills=by_id[fid]["explanation"]["matched_skills"] if fid in by_id else [],
                summary=by_id[fid]["explanation"]["summary"] if fid in by_id else "",
            )
            for fid in req.freelancer_ids
        ],
    )


@router.post("/freelancer/register", response_model=RegisterResponse, status_code=201)
def register_freelancer(profile: FreelancerProfile) -> RegisterResponse:
    data = profile.model_dump()
    _bm25_index.add_one(data)  # full rebuild under lock (muc 5.3)
    _match_cache.clear()

    # Only mirror into the SBERT index if it is already in memory — never load the
    # heavy fallback model just to register a freelancer.
    sbert_indexed = False
    if _sbert_fallback.loaded:
        _sbert_fallback.add_one(data)
        sbert_indexed = True

    return RegisterResponse(
        id=profile.id, bm25_index_size=len(_bm25_index), sbert_indexed=sbert_indexed
    )


@router.get("/health", response_model=MatchingHealth)
def matching_health() -> MatchingHealth:
    return MatchingHealth(
        bm25_index_size=len(_bm25_index), sbert_loaded=_sbert_fallback.loaded
    )
