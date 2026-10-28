"""Unit tests for Translator (muc 6 step 4).

The real opus-mt-vi-en model is ~300MB — never downloaded in tests. The pipeline
is mocked; what we verify is the CONTRACT router.py depends on: returns the
translated string on success, raises TranslationError on every failure mode.
"""

from __future__ import annotations

import time

import pytest

from app.matching.services.translator import TranslationError, Translator, model_source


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


def test_warm_loads_once_even_when_a_request_races_it(monkeypatch):
    """Startup warm-up and a first request at the same time load the model ONCE
    (two concurrent loads would double the ~300MB model in RAM)."""
    import threading

    loads = []
    started = threading.Event()

    def slow_load(self):
        loads.append(1)
        started.set()
        time.sleep(0.2)
        self._pipeline = lambda text, max_length=512: [{"translation_text": "ok"}]

    monkeypatch.setattr(Translator, "_load", slow_load)
    t = Translator()
    warm = threading.Thread(target=t.warm)
    warm.start()
    started.wait(1)
    assert t.translate_vi_to_en("Cần thiết kế logo") == "ok"
    warm.join()
    assert len(loads) == 1


def test_warm_failure_is_swallowed_and_requests_still_fall_back(monkeypatch):
    def failing_load(self):
        raise OSError("no internet")

    monkeypatch.setattr(Translator, "_load", failing_load)
    t = Translator()
    t.warm()  # must not raise: the service still starts
    with pytest.raises(TranslationError):
        t.translate_vi_to_en("Xây dựng ứng dụng di động")


def test_model_source_prefers_the_bundled_model(monkeypatch):
    # The image sets TRANSLATOR_MODEL_DIR to the pinned copy from artifacts.lock.
    monkeypatch.setenv("TRANSLATOR_MODEL_DIR", "/opt/ai-artifacts/translator/opus-mt-vi-en")
    assert model_source() == "/opt/ai-artifacts/translator/opus-mt-vi-en"
    monkeypatch.delenv("TRANSLATOR_MODEL_DIR")
    assert model_source() == "Helsinki-NLP/opus-mt-vi-en"
