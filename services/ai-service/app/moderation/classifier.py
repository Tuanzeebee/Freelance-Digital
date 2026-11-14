"""NSFW image classifier (ADR-035 D10): a pretrained ViT run locally on CPU.

The weights come from the ai-artifacts bundle (NSFW_MODEL_DIR), never from the
network at runtime. Preprocessing follows the model's preprocessor_config.json
(resize, rescale, normalize) with Pillow + numpy, so it does not depend on
which image-processor class a transformers version picks.
"""
from __future__ import annotations

import io
import json
import os
import threading
from pathlib import Path

import numpy as np

from app.model_load import MODEL_LOAD_LOCK

MODEL_REPO = "Falconsai/nsfw_image_detection"
MODEL_REVISION = "96cb0d0342c7afb80cab76ecc58b265fa44da256"
DEFAULT_MODEL_DIR = "/opt/ai-artifacts/moderation/nsfw"


class NsfwClassifier:
    model_id = f"{MODEL_REPO}@{MODEL_REVISION[:7]}"

    def __init__(self, model_dir: str | None = None):
        self._dir = Path(model_dir or os.getenv("NSFW_MODEL_DIR", DEFAULT_MODEL_DIR))
        self._lock = threading.Lock()
        self._model = None

    def load(self) -> None:
        """Load once; raises when the weights are missing (caller fails closed)."""
        if self._model is not None:  # score() calls this per image: skip the shared lock
            return
        with self._lock, MODEL_LOAD_LOCK:
            if self._model is not None:
                return
            import torch
            from transformers import AutoModelForImageClassification

            cfg = json.loads((self._dir / "preprocessor_config.json").read_text(encoding="utf-8"))
            model = AutoModelForImageClassification.from_pretrained(self._dir)
            model.eval()
            labels = {v.lower(): int(k) for k, v in model.config.id2label.items()}
            if "nsfw" not in labels:
                raise ValueError(f"model has no nsfw label: {model.config.id2label}")
            self._size = (cfg["size"]["width"], cfg["size"]["height"])
            self._resample = cfg.get("resample", 2)
            self._rescale = cfg.get("rescale_factor", 1 / 255)
            self._mean = np.array(cfg["image_mean"], dtype=np.float32)
            self._std = np.array(cfg["image_std"], dtype=np.float32)
            self._nsfw = labels["nsfw"]
            self._torch = torch
            torch.set_num_threads(max(1, min(2, os.cpu_count() or 1)))
            self._model = model

    def score(self, data: bytes) -> float:
        """Probability that the image is NSFW, in [0, 1]."""
        from PIL import Image

        self.load()
        with Image.open(io.BytesIO(data)) as img:
            rgb = img.convert("RGB").resize(self._size, resample=self._resample)
        x = np.asarray(rgb, dtype=np.float32) * self._rescale
        x = (x - self._mean) / self._std
        pixels = self._torch.from_numpy(x.transpose(2, 0, 1)).unsqueeze(0)
        with self._torch.inference_mode():
            logits = self._model(pixel_values=pixels).logits
        return float(logits.softmax(-1)[0, self._nsfw])


_classifier: NsfwClassifier | None = None


def get_classifier() -> NsfwClassifier:
    global _classifier
    if _classifier is None:
        _classifier = NsfwClassifier()
    return _classifier
