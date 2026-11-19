"""Shared test fixtures for the matching module.

Tests are grounded in REAL data (data/merged_clean.csv) rather than invented rows,
so the assertions reflect the actual token/skill distribution the BM25 core will see.
"""

from __future__ import annotations

import csv
import itertools
import json
from pathlib import Path

import pytest

# data/ lives next to the matching package: app/matching/data/merged_clean.csv
_DATA_DIR = Path(__file__).resolve().parent.parent / "data"
_MERGED_CLEAN = _DATA_DIR / "merged_clean.csv"

# Keep the slice small so tests stay fast and deterministic (file order).
_SAMPLE_SIZE = 500


def _parse_skills(raw: str) -> list[str]:
    """merged_clean.csv stores skills as a JSON-encoded list string; be defensive."""
    if not raw:
        return []
    try:
        value = json.loads(raw)
    except (json.JSONDecodeError, TypeError):
        return []
    return [str(s) for s in value] if isinstance(value, list) else []


@pytest.fixture(scope="session")
def real_profiles() -> list[dict]:
    """First ``_SAMPLE_SIZE`` rows of merged_clean.csv as freelancer-like profiles.

    Each profile: {id, title, skills(list), bio, experience_level, rating}. We treat
    a job row's (title, skills, description) as a profile document — enough to exercise
    BM25 ranking and language routing on real text without needing the freelancer xlsx.
    """
    if not _MERGED_CLEAN.exists():  # pragma: no cover - guards a misconfigured checkout
        pytest.skip(f"missing test data: {_MERGED_CLEAN}")

    profiles: list[dict] = []
    with _MERGED_CLEAN.open(encoding="utf-8", newline="") as f:
        reader = csv.DictReader(f)
        for row in itertools.islice(reader, _SAMPLE_SIZE):
            profiles.append(
                {
                    "id": row["job_id"],
                    "title": row["title"],
                    "skills": _parse_skills(row["skills"]),
                    "bio": row["description"],
                    "experience_level": row["experience_level"],
                    "rating": row["rating"],
                }
            )
    return profiles


@pytest.fixture(autouse=True)
def _clear_router_caches():
    """Tests swap the index and the models per test: a cached match or translation from an
    earlier test must not answer the next one (ADR-057)."""
    import sys

    router = sys.modules.get("app.matching.router")
    if router is not None:
        router._match_cache.clear()
        router._translate_cache.clear()
    yield
