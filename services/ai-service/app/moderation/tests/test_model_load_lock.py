"""Model loads share one lock: transformers' lazy imports raced across the startup
threads on staging and disabled moderation ("cannot import name AutoModelFor...")."""
import threading

from app.matching.services.translator import Translator
from app.model_load import MODEL_LOAD_LOCK
from app.moderation.classifier import NsfwClassifier


def _blocked_while_lock_held(fn) -> bool:
    done = threading.Event()

    def run():
        try:
            fn()
        except Exception:  # noqa: BLE001 — missing weights is fine, only the ordering matters
            pass
        done.set()

    with MODEL_LOAD_LOCK:
        threading.Thread(target=run, daemon=True).start()
        waited = not done.wait(0.3)
    return waited and done.wait(120)  # first `import torch` can take a while


def test_classifier_load_waits_for_other_model_loads(tmp_path):
    assert _blocked_while_lock_held(NsfwClassifier(str(tmp_path)).load)


def test_translator_load_waits_for_other_model_loads(monkeypatch):
    t = Translator()
    monkeypatch.setattr(t, "_load", lambda: None)
    assert _blocked_while_lock_held(t._ensure_loaded)
