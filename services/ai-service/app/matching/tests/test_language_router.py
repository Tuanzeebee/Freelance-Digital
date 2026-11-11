"""Unit tests for language_router.detect_language (muc 6 step 2)."""

from __future__ import annotations

import itertools

from app.matching.services.language_router import detect_language

# Handcrafted Vietnamese domain phrases. merged_clean.csv has no Vietnamese rows
# (it is an English Upwork dump), so the "vi" side must be authored by hand.
VIETNAMESE_QUERIES = [
    "Tôi cần một lập trình viên React giỏi",
    "Cần thiết kế logo cho thương hiệu thời trang",
    "Tìm freelancer viết nội dung marketing tiếng Việt",
    "Xây dựng ứng dụng di động bằng Flutter",
]


def test_real_english_titles_detected_as_en(real_profiles):
    """Real EN titles pulled from merged_clean.csv must all route to BM25 ("en")."""
    titles = [p["title"] for p in itertools.islice(real_profiles, 30) if p["title"].strip()]
    assert titles, "fixture yielded no usable titles"
    for title in titles:
        assert detect_language(title) == "en", title


def test_vietnamese_queries_detected_as_vi():
    for query in VIETNAMESE_QUERIES:
        assert detect_language(query) == "vi", query


def test_mixed_language_with_vietnamese_diacritic_is_vi():
    # "cần" carries the diacritic ầ -> Vietnamese, even though the rest is English.
    assert detect_language("React developer cần gấp") == "vi"


def test_empty_and_whitespace_default_to_en():
    assert detect_language("") == "en"
    assert detect_language("   ") == "en"


def test_pure_english_sentence_is_en():
    assert detect_language("Looking for a senior Python engineer") == "en"


UNACCENTED_VIETNAMESE = [
    "Can tuyen lap trinh vien React lam dashboard",
    "can nguoi thiet ke logo cho quan ca phe",
    "Tim freelancer viet bai chuan SEO ve du lich",
    "Quan ly fanpage va Instagram cho nha hang",
]


def test_unaccented_vietnamese_detected_as_vi():
    for query in UNACCENTED_VIETNAMESE:
        assert detect_language(query) == "vi", query


def test_real_english_postings_never_detected_as_vi(real_profiles):
    """The unaccented rule on titles AND descriptions: English prose containing "can", "hang",
    "ban" stays English. (Postings with Latin diacritics, e.g. French "PRÉVAL", are the
    diacritic rule's known limitation, unchanged here.)"""
    texts = [t for p in real_profiles if (t := f"{p['title']}. {p['bio']}").isascii()]
    assert len(texts) > 300
    assert [t[:80] for t in texts if detect_language(t) == "vi"] == []


def test_one_vietnamese_looking_word_is_not_enough():
    assert detect_language("Toi") == "en"
    assert detect_language("Need help to hang posters in the office") == "en"
