"""Moderation consumer: image.moderate -> image.moderated.<kind> (ADR-035 D10)."""
import json

import pytest

from app.moderation.consumer import handle_image_moderate


class FakeClassifier:
    model_id = "fake/nsfw@abc"

    def __init__(self, score=0.0, exc=None):
        self._score, self._exc = score, exc
        self.seen = None

    def score(self, data: bytes) -> float:
        if self._exc:
            raise self._exc
        self.seen = data
        return self._score


EVENT = {
    "event_id": "e1",
    "kind": "asset",
    "ref_id": "img-1",
    "parent_id": "asset-1",
    "image_url": "http://minio/asset-media/x?sig=secret",
    "occurred_at": "2026-11-03T00:00:00Z",
}


def ok_fetch(url: str) -> bytes:
    return b"jpeg-bytes"


def run(event=EVENT, score=0.0, exc=None, fetch=ok_fetch, threshold=0.8):
    return handle_image_moderate(event, FakeClassifier(score, exc), fetch=fetch, threshold=threshold)


def test_moderate_score_above_threshold_is_nsfw():
    out = run(score=0.93)
    assert out["verdict"] == "nsfw"
    assert out["score"] == pytest.approx(0.93)
    assert out["ref_id"] == "img-1" and out["parent_id"] == "asset-1" and out["kind"] == "asset"
    assert out["model"] == "fake/nsfw@abc"


def test_moderate_score_at_threshold_is_nsfw():
    assert run(score=0.8)["verdict"] == "nsfw"


def test_moderate_score_below_threshold_is_safe():
    out = run(score=0.12)
    assert out["verdict"] == "safe"


def test_moderate_fetch_error_is_error_verdict():
    def boom(url):
        raise RuntimeError("403 expired")

    out = run(fetch=boom)
    assert out["verdict"] == "error" and out["score"] is None
    assert out["ref_id"] == "img-1"


def test_moderate_classifier_error_is_error_verdict():
    out = run(exc=ValueError("cannot identify image"))
    assert out["verdict"] == "error"


@pytest.mark.parametrize(
    "patch",
    [{"ref_id": ""}, {"ref_id": None}, {"kind": "user"}, {"kind": None}, {"image_url": ""}],
)
def test_moderate_missing_ref_or_bad_kind_returns_none(patch):
    assert run(event={**EVENT, **patch}) is None


def test_moderate_payload_has_no_image_bytes_or_url():
    out = run(score=0.5)
    text = json.dumps(out)
    assert "jpeg-bytes" not in text and "secret" not in text and "image_url" not in out


def test_routing_key_per_kind():
    from app.moderation.consumer import routing_key

    assert routing_key({"kind": "asset"}) == "image.moderated.asset"
    assert routing_key({"kind": "job"}) == "image.moderated.job"


def test_preview_kind_routes_to_preview():
    # PE-1 Part C: preview pages are moderated like gallery images and answered on their own key.
    from app.moderation.consumer import routing_key

    out = handle_image_moderate({**EVENT, "kind": "preview", "ref_id": "page-1", "parent_id": "preview-1"}, FakeClassifier(score=0.95), fetch=lambda url: b"img")
    assert out["kind"] == "preview" and out["verdict"] == "nsfw" and out["parent_id"] == "preview-1"
    assert routing_key(out) == "image.moderated.preview"
