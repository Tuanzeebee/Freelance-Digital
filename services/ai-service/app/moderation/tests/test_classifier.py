"""Real-model smoke test: runs only where the NSFW weights are present
(NSFW_MODEL_DIR, e.g. inside the ai-service image or after ai-artifacts fetch)."""
import io
import os
from pathlib import Path

import pytest

MODEL_DIR = os.getenv("NSFW_MODEL_DIR", "/opt/ai-artifacts/moderation/nsfw")
pytestmark = pytest.mark.skipif(
    not (Path(MODEL_DIR) / "model.safetensors").is_file(), reason="NSFW model not present"
)


def _jpeg(color, size=(480, 320)) -> bytes:
    from PIL import Image

    buf = io.BytesIO()
    Image.new("RGB", size, color).save(buf, format="JPEG")
    return buf.getvalue()


def test_classifier_plain_images_score_low():
    from app.moderation.classifier import NsfwClassifier

    clf = NsfwClassifier(MODEL_DIR)
    for color in ("white", (30, 30, 30), (40, 120, 200)):
        assert 0.0 <= clf.score(_jpeg(color)) < 0.5


def test_classifier_rejects_non_image_bytes():
    from PIL import UnidentifiedImageError

    from app.moderation.classifier import NsfwClassifier

    with pytest.raises(UnidentifiedImageError):
        NsfwClassifier(MODEL_DIR).score(b"MZ\x90\x00not an image")
