"""Unit tests for Translator (muc 6 step 4).

The real opus-mt-vi-en model is ~300MB — never downloaded in tests. The pipeline
is mocked; what we verify is the CONTRACT router.py depends on: returns the
translated string on success, raises TranslationError on every failure mode.
"""

from __future__ import annotations

import time

import pytest

from app.matching.services.translator import TranslationError, Translator


def test_translate_returns_pipeline_text():
    t = Translator()
    t._pipeline = lambda text, max_length=512: [{"translation_text": "I need a React developer"}]
    assert t.translate_vi_to_en("Tôi cần một lập trình viên React") == "I need a React developer"


def test_pipeline_error_wrapped_as_translation_error():
    t = Translator()

    def boom(text, max_length=512):
        raise RuntimeError("model crashed")

    t._pipeline = boom
    with pytest.raises(TranslationError):
        t.translate_vi_to_en("Cần thiết kế logo")


def test_load_failure_wrapped_as_translation_error(monkeypatch):
    t = Translator()

    def failing_load(self):
        raise ImportError("No module named 'transformers'")

    monkeypatch.setattr(Translator, "_load", failing_load)
    with pytest.raises(TranslationError):
        t.translate_vi_to_en("Xây dựng ứng dụng di động")


def test_slow_inference_times_out():
    t = Translator(timeout_s=0.05)

    def slow(text, max_length=512):
        time.sleep(0.3)
        return [{"translation_text": "too late"}]

    t._pipeline = slow
    with pytest.raises(TranslationError, match="timed out"):
        t.translate_vi_to_en("Tìm freelancer viết nội dung")
