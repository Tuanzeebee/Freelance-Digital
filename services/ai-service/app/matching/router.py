"""Matching API — routing flow per AI_MATCHING_MODULE.md muc 5.6.

    Query EN -> BM25 -> re-rank
    Query VI -> MT vi->en -> BM25 -> re-rank
               (translator fails -> SBERT multilingual fallback -> re-rank)

BM25 is the core by measured benchmark, NOT by assumption — see muc 1 before
changing this. Mounted at /api/v1/matching (repo convention; the spec's
/api/v1/ai/* prefix maps here).
"""

from __future__ import annotations

import logging
import os
from pathlib import Path

from fastapi import APIRouter

from app.matching.schemas import (
    FreelancerProfile,
    MatchedFreelancer,
    MatchingHealth,
    MatchRequest,
    MatchResponse,
    RegisterResponse,
)
from app.matching.services.bm25_index import FreelancerBM25Index
from app.matching.services.language_router import detect_language
from app.matching.services.reranker import MatchingReRanker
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
_sbert_fallback = SBERTFallbackIndex()  # lazy — loads its model only if ever used
_reranker = MatchingReRanker()


@router.post("/match", response_model=MatchResponse)
def match(req: MatchRequest) -> MatchResponse:
    job_text = " ".join(
        part for part in (req.title, req.description, " ".join(req.required_skills)) if part
    )

    if detect_language(job_text) == "en":
        candidates = _bm25_index.search(job_text, _RETRIEVE_K)
        method, score_key = "bm25", "bm25_score"
    else:
        try:
            translated = _translator.translate_vi_to_en(job_text)
            candidates = _bm25_index.search(translated, _RETRIEVE_K)
            method, score_key = "bm25_translated", "bm25_score"
        except TranslationError:
            candidates = _sbert_fallback.search(job_text, _RETRIEVE_K)
            method, score_key = "sbert_fallback", "sbert_score"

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
            )
            for c in ranked
        ],
    )


@router.post("/freelancer/register", response_model=RegisterResponse, status_code=201)
def register_freelancer(profile: FreelancerProfile) -> RegisterResponse:
    data = profile.model_dump()
    _bm25_index.add_one(data)  # full rebuild under lock (muc 5.3)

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
