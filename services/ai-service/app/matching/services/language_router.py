"""Language routing for the AI matching pipeline.

Why this exists: BM25 collapses on Vietnamese queries (no token overlap with the English
profile text; measured in evaluation/nckh_matching_eval.ipynb, 2-9% of the English NDCG@10).
So we detect language up front and route (ADR-042):

    en -> BM25
    vi -> multilingual SBERT (MT vi->en -> BM25 only if SBERT is unavailable)

This module answers only the first question: is the query Vietnamese or English?
Two lightweight heuristics, no model:

1. Vietnamese diacritics anywhere -> "vi" (also for code-mixed text such as
   "React developer cần gấp").
2. Vietnamese typed WITHOUT diacritics ("can tuyen dev React lam dashboard"): "vi" when
   at least 2 words, and at least a quarter of all words, are common unaccented
   Vietnamese syllables. Measured: 98% of unaccented Vietnamese queries detected, 0 of
   40,000 English Upwork titles/descriptions misdetected.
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

# Frequent Vietnamese syllables once the diacritics are stripped. English homographs that
# are common in English text ("the", "an", "do", "so", "to", "con", "ai") are left out; the
# 25% share rule absorbs the rest ("can", "hang", "ban" also occur in English).
_UNACCENTED_VI = frozenset(
    [
        "anh", "ba", "bai", "ban", "bang", "bao", "cac", "cach", "can", "cao", "cap", "cau", "chi",
        "chinh", "cho", "chon", "chu", "chuc", "chung", "chuyen", "cua", "cuoc", "cung", "dai",
        "dang", "danh", "dat", "den", "deu", "dich", "dien", "dinh", "doanh", "doi", "dong", "duoc",
        "duong", "gia", "giai", "gian", "giao", "gioi", "giup", "gui", "hang", "hay", "hien", "hieu",
        "hinh", "hoac", "hoc", "hoi", "hon", "hop", "huong", "khach", "khai", "khi", "khoa", "khong",
        "kinh", "lai", "lam", "len", "lien", "loai", "luong", "minh", "moi", "mot", "muc", "muon",
        "nang", "nay", "neu", "nghe", "nghiem", "ngay", "nghiep", "ngoai", "nguoi", "nhan", "nhanh",
        "nhat", "nhieu", "nho", "nhu", "nhung", "noi", "nua", "phai", "phan", "phat", "phong", "quan",
        "quang", "sach", "sang", "sinh", "sua", "tam", "tang", "tao", "thi", "thiet", "thoi", "thong",
        "thu", "thuc", "thuong", "tien", "tiep", "tim", "toan", "toi", "tot", "trang", "tren",
        "trinh", "trong", "truoc", "truong", "tuan", "tuong", "tuyen", "uu", "van", "viec", "vien",
        "viet", "voi", "xay", "xuat", "yeu",
    ]
)
_UNACCENTED_MIN_HITS = 2
_UNACCENTED_MIN_SHARE = 0.25
_WORD_RE = re.compile(r"[a-z]+")


def detect_language(text: str) -> Literal["vi", "en"]:
    """Return ``"vi"`` for Vietnamese (with or without diacritics), else ``"en"``.

    Empty/whitespace-only input defaults to ``"en"``.
    """
    if not text or not text.strip():
        return "en"
    if _VIETNAMESE_RE.search(text):
        return "vi"
    words = _WORD_RE.findall(text.lower())
    hits = sum(w in _UNACCENTED_VI for w in words)
    if hits >= _UNACCENTED_MIN_HITS and hits >= _UNACCENTED_MIN_SHARE * len(words):
        return "vi"
    return "en"
