"""Pydantic schemas for the matching API (AI_MATCHING_MODULE.md muc 5.6 / step 7)."""

from __future__ import annotations

from typing import Annotated, Any, Literal

from pydantic import BaseModel, Field

RetrievalMethod = Literal["bm25", "sbert", "bm25_translated"]  # ADR-042


class MatchRequest(BaseModel):
    # Bounds = job-service's job limits (ADR-008): a job that can be posted can be
    # matched, and one call stays cheap (VI translation is ~1s of CPU per call).
    title: str = Field(max_length=120)
    description: str = Field("", max_length=5000)
    required_skills: list[Annotated[str, Field(max_length=50)]] = Field(default_factory=list, max_length=15)
    # Present in the job-posting contract (muc 2) but not used in ranking yet.
    budget: float | None = None
    experience_level: str | None = Field(None, max_length=50)
    top_k: int = Field(5, ge=1, le=50)


class MatchedFreelancer(BaseModel):
    id: str
    title: str = ""
    skills: list[str] = Field(default_factory=list)
    final_score: float
    retrieval_score: float  # raw BM25 or SBERT score, depending on path
    skill_match_score: float
    explanation: dict[str, Any]
    username: str = ""
    display_name: str = ""
    avatar_url: str = ""
    rating: float = 0.0


class MatchResponse(BaseModel):
    # Which path served the query — logged/returned to measure real path usage
    # and debug routing (muc 5.6).
    retrieval_method: RetrievalMethod
    matches: list[MatchedFreelancer]


class ScoreRequest(BaseModel):
    # Same job bounds as MatchRequest; at most 50 freelancers, one applicants page (spec 2026-10-20-dot1 D6).
    title: str = Field(max_length=120)
    description: str = Field("", max_length=5000)
    required_skills: list[Annotated[str, Field(max_length=50)]] = Field(default_factory=list, max_length=15)
    freelancer_ids: list[Annotated[str, Field(max_length=64)]] = Field(min_length=1, max_length=50)


class FreelancerScore(BaseModel):
    id: str
    indexed: bool  # False: no active match card for this account, so no score
    score: float | None
    matched_skills: list[str] = Field(default_factory=list)
    summary: str = ""


class ScoreResponse(BaseModel):
    # skills_only: vi->en translation failed, so the content part counts 0.
    retrieval_method: Literal["bm25", "bm25_translated", "skills_only"]
    scores: list[FreelancerScore]


class FreelancerProfile(BaseModel):
    id: str
    title: str
    skills: list[str] = Field(default_factory=list)
    bio: str = ""
    specializations: str = ""
    rating: float = Field(0.0, ge=0, le=5)
    completion_rate: float = Field(0.0, ge=0, le=1)
    username: str = ""
    display_name: str = ""
    avatar_url: str = ""


class RegisterResponse(BaseModel):
    id: str
    bm25_index_size: int
    sbert_indexed: bool


class MatchingHealth(BaseModel):
    bm25_index_size: int
    sbert_loaded: bool
