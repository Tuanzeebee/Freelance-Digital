"""Language routing for the AI matching pipeline.

Why this exists (see AI_MATCHING_MODULE.md muc 1): BM25 is the retrieval CORE, but
the benchmark showed BM25 collapses on Vietnamese queries (-96%, no token overlap).
So we detect language up front and route:

    en -> BM25 directly
    vi -> MT (vi->en) -> BM25   (SBERT multilingual is only a fallback if MT fails)

This module answers only the first question: is the query Vietnamese or English?
It uses a lightweight diacritic heuristic (muc 5.1) — no heavy model needed.
"""

from __future__ import annotations

import re
from typing import Literal

# Precomposed Vietnamese letters (structural + all tone-marked vowels). Presence of
# any of these is a strong signal the text is Vietnamese. Built lowercase, then the
# regex is compiled case-insensitively so uppercase forms match too.
_VIETNAMESE_CHARS = (
    "ăâđêôơư"
    "àáảãạằắẳẵặầấẩẫậ"
    "èéẻẽẹềếểễệ"
    "ìíỉĩị"
    "òóỏõọồốổỗộờớởỡợ"
    "ùúủũụừứửữự"
    "ỳýỷỹỵ"
)
_VIETNAMESE_RE = re.compile(f"[{_VIETNAMESE_CHARS}]", re.IGNORECASE)


def detect_language(text: str) -> Literal["vi", "en"]:
    """Return ``"vi"`` if the text carries Vietnamese diacritics, else ``"en"``.

    Heuristic and intentionally simple. Limitation: Vietnamese written WITHOUT
    diacritics (e.g. "toi can lap trinh vien") looks like English and will be
    classified ``"en"``. That is acceptable for now; a ``langdetect`` fallback can
    be layered on later (muc 5.1) if the miss rate matters on real FDASmart data.

    Empty/whitespace-only input defaults to ``"en"``.
    """
    if not text or not text.strip():
        return "en"
    return "vi" if _VIETNAMESE_RE.search(text) else "en"
