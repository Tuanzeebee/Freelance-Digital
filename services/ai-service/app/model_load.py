"""One lock for every heavy model load (SBERT, vi->en, NSFW).

transformers resolves its classes through a lazy module that is not safe to import from
several threads at once: with SBERT_WARMUP/TRANSLATOR_WARMUP on, the warm-up threads and the
moderation consumer raced at startup and got "cannot import name 'AutoModelFor...'", which
disabled image moderation until the next restart. Loads are run one at a time instead.
"""
import threading

MODEL_LOAD_LOCK = threading.Lock()
