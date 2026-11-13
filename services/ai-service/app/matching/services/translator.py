"""vi->en machine translation — the FALLBACK for Vietnamese queries (ADR-042).

Vietnamese queries go to multilingual SBERT first; this translator (-> BM25) runs only
when SBERT cannot load. The older claim that MT -> BM25 beats multilingual SBERT by +35%
(AI_MATCHING_MODULE.md muc 1) was not reproduced on this code: SBERT won on both
Vietnamese query sets (evaluation/nckh_matching_eval.ipynb). The model also drops the
first/last sentence when given a whole paragraph.

Wraps the local HF model ``Helsinki-NLP/opus-mt-vi-en`` (same one the benchmark
used). To swap in an external MT API instead (lighter, no model download), keep
the same contract: ``translate_vi_to_en(text) -> str`` raising ``TranslationError``
on any failure — router.py only depends on that.
"""

from __future__ import annotations

import logging
import os
import threading
from concurrent.futures import ThreadPoolExecutor
from concurrent.futures import TimeoutError as FutureTimeoutError

from app.model_load import MODEL_LOAD_LOCK

_MODEL_NAME = "Helsinki-NLP/opus-mt-vi-en"
_MAX_LENGTH = 512


def model_source() -> str:
    """The image ships the pinned model (TRANSLATOR_MODEL_DIR, artifacts.lock) so it never
    reaches the Hugging Face Hub; without it (local dev, tests) the hub name is used."""
    return os.getenv("TRANSLATOR_MODEL_DIR") or _MODEL_NAME


class TranslationError(Exception):
    """Raised on ANY translation failure (load, inference, timeout).

    router.py catches exactly this to switch to the SBERT fallback path.
    """


class Translator:
    """Lazy-loading wrapper around the opus-mt-vi-en translation pipeline.

    The model loads once, on first use (not at service start — it is only needed
    for Vietnamese queries). Inference is bounded by ``timeout_s`` so a hung model
    degrades into the SBERT fallback instead of hanging the request.
    """

    def __init__(self, timeout_s: float = 10.0) -> None:
        self.timeout_s = timeout_s
        self._pipeline = None
        self._executor = ThreadPoolExecutor(max_workers=1)
        # Startup warm-up and a first request must not load the ~300MB model twice.
        self._load_lock = threading.Lock()

    def _ensure_loaded(self) -> None:
        with self._load_lock:
            if self._pipeline is None:
                with MODEL_LOAD_LOCK:
                    self._load()

    def warm(self) -> None:
        """Load the model ahead of the first Vietnamese query (called at startup in
        a background thread): a cold load takes tens of seconds, longer than the web
        proxy waits. A failure here is only logged; requests retry the load."""
        try:
            self._ensure_loaded()
        except Exception:
            logging.getLogger(__name__).warning("vi->en model warm-up failed", exc_info=True)

    def _load(self) -> None:
        # transformers v5 removed the "translation" pipeline task, so we call the
        # tokenizer + seq2seq model directly (works on both v4 and v5) and keep a
        # pipeline-shaped callable as the internal seam.
        import torch  # heavy deps, imported only when needed
        from transformers import AutoModelForSeq2SeqLM, AutoTokenizer

        source = model_source()
        tokenizer = AutoTokenizer.from_pretrained(source)
        model = AutoModelForSeq2SeqLM.from_pretrained(source)
        model.eval()

        def translate(text: str, max_length: int = _MAX_LENGTH) -> list[dict]:
            inputs = tokenizer(
                text, return_tensors="pt", truncation=True, max_length=max_length
            )
            with torch.inference_mode():
                output = model.generate(**inputs, max_length=max_length)
            decoded = tokenizer.decode(output[0], skip_special_tokens=True)
            return [{"translation_text": decoded}]

        self._pipeline = translate

    def translate_vi_to_en(self, text: str) -> str:
        try:
            if self._pipeline is None:
                # First-call model load is NOT under the timeout: a legitimate cold
                # download can take longer than any sane inference timeout.
                self._ensure_loaded()
            future = self._executor.submit(self._pipeline, text, max_length=_MAX_LENGTH)
            result = future.result(timeout=self.timeout_s)
            return result[0]["translation_text"]
        except FutureTimeoutError as exc:
            raise TranslationError(
                f"translation timed out after {self.timeout_s}s"
            ) from exc
        except TranslationError:
            raise
        except Exception as exc:  # model missing, load failure, bad output, ...
            raise TranslationError(f"vi->en translation failed: {exc}") from exc
