"""Event → detection.completed payload, engine/fetch/owner giả lập."""
import json

from app.similarity.detection import policy
from app.similarity.detection.consumer import fetch_bundle, handle_asset_uploaded
from app.similarity.detection.engine import FileResult, ScanResult


class FakeEngine:
    def __init__(self, scan_result=None, exc=None):
        self._scan = scan_result
        self._exc = exc

    def scan(self, data: bytes) -> ScanResult:
        if self._exc:
            raise self._exc
        return self._scan

    def level_of(self, score: float) -> str:
        return "very_high" if score >= 0.8 else "medium" if score >= 0.445 else "safe"


EVENT = {
    "asset_id": "a-1",
    "owner_id": "owner-A",
    "content_hash": "h" * 64,
    "cid": "QmX",
}


def clean_scan(files=(), **fps):
    return ScanResult(
        files=list(files),
        skipped={},
        partial=False,
        elapsed_ms=5,
        query_rare_fps=fps.get("query_rare_fps", {}),
        doc_rare_fps=fps.get("doc_rare_fps", {}),
    )


def fetch_ok(event, **_):
    return b"PK\x03\x04fakezip"


def test_clean_bundle_passes():
    out = handle_asset_uploaded(EVENT, FakeEngine(clean_scan()), fetch=fetch_ok)
    assert out["verdict"] == policy.PASS
    assert out["level"] == "safe"
    assert out["asset_id"] == "a-1"
    assert out["cid"] == "QmX"  # passthrough for blockchain-service
    assert out["error"] is None
    assert out["summary"]["files_scanned"] == 0


def test_very_high_other_owner_goes_to_pending_review():
    files = [
        FileResult(
            path="src/copy.py", lang="python", size=100, score=0.92, level="very_high",
            is_suspect=True, matched_doc="X::orig.py", matched_spans=[{"a": 1}],
        )
    ]
    scan = clean_scan(
        files,
        query_rare_fps={"src/copy.py": {1, 2, 3}},
        doc_rare_fps={"X::orig.py": {1, 2, 3}},
    )
    out = handle_asset_uploaded(EVENT, FakeEngine(scan), fetch=fetch_ok)
    assert out["verdict"] == policy.PENDING_REVIEW
    assert out["level"] == "very_high"
    assert out["project_matches"][0]["project"] == "X"
    assert out["evidence"][0]["matched_spans"] == [{"a": 1}]


def test_very_high_same_owner_suggests_new_version():
    files = [
        FileResult(
            path="src/copy.py", lang="python", size=100, score=0.92, level="very_high",
            is_suspect=True, matched_doc="X::orig.py",
        )
    ]
    scan = clean_scan(
        files,
        query_rare_fps={"src/copy.py": {1}},
        doc_rare_fps={"X::orig.py": {1}},
    )
    out = handle_asset_uploaded(
        EVENT, FakeEngine(scan), fetch=fetch_ok, owner_of=lambda project: "owner-A"
    )
    assert out["verdict"] == policy.NEW_VERSION


def test_fetch_failure_becomes_error_verdict():
    def fetch_boom(event, **_):
        raise ValueError("event has no cid — bundle not pinned to IPFS")

    out = handle_asset_uploaded(EVENT, FakeEngine(clean_scan()), fetch=fetch_boom)
    assert out["verdict"] == "ERROR"
    assert out["error"] == "ValueError"
    assert out["asset_id"] == "a-1"


def test_fetch_error_never_carries_the_presigned_url():
    # asset-service shows this field to the seller; an HTTP error message quotes the request URL.
    url = "http://minio:9000/assets/k?X-Amz-Credential=AKIAEXAMPLE%2F20261127&X-Amz-Signature=deadbeef"

    def fetch_403(event, **_):
        raise RuntimeError(f"Client error '403 Forbidden' for url '{url}'")

    out = handle_asset_uploaded(EVENT, FakeEngine(clean_scan()), fetch=fetch_403)
    assert out["verdict"] == "ERROR"
    assert "minio" not in out["error"] and "X-Amz" not in out["error"]


def test_scan_failure_becomes_error_verdict():
    out = handle_asset_uploaded(
        EVENT, FakeEngine(exc=ValueError("not a zip")), fetch=fetch_ok
    )
    assert out["verdict"] == "ERROR"
    assert out["error"] == "ValueError"


def test_missing_ids_rejected_without_fetch():
    out = handle_asset_uploaded({"cid": "QmX"}, FakeEngine(clean_scan()))
    assert out["verdict"] == "ERROR"


def test_payload_never_contains_is_violation():
    files = [
        FileResult(
            path="a.py", lang="python", size=1, score=0.9, level="very_high",
            is_suspect=True, matched_doc="X::a.py",
        )
    ]
    scan = clean_scan(files, query_rare_fps={"a.py": {1}}, doc_rare_fps={"X::a.py": {1}})
    out = handle_asset_uploaded(EVENT, FakeEngine(scan), fetch=fetch_ok)
    assert "is_violation" not in json.dumps(out)  # §13


# --- fetch_bundle URL building ---------------------------------------------------
def test_fetch_bundle_requires_cid_for_ipfs_template():
    try:
        fetch_bundle({"cid": "", "content_hash": "x"}, url_template="http://gw/{cid}")
        raise AssertionError("expected ValueError")
    except ValueError as exc:
        assert "no cid" in str(exc)


def test_fetch_bundle_supports_content_hash_template(monkeypatch):
    seen = {}

    class Resp:
        content = b"data"

        def raise_for_status(self):
            pass

    def fake_get(url, **kw):
        seen["url"] = url
        return Resp()

    import httpx

    monkeypatch.setattr(httpx, "get", fake_get)
    data = fetch_bundle(
        {"cid": "", "content_hash": "abc"}, url_template="http://local:9/{content_hash}"
    )
    assert data == b"data"
    assert seen["url"] == "http://local:9/abc"


def test_fetch_bundle_prefers_presigned_bundle_url(monkeypatch):
    seen = {}

    class Resp:
        content = b"zip"

        def raise_for_status(self):
            pass

    def fake_get(url, **kw):
        seen["url"] = url
        return Resp()

    import httpx

    monkeypatch.setattr(httpx, "get", fake_get)
    presigned = "http://minio:9000/asset-staging/a/bundle.zip?X-Amz-Signature=s"
    data = fetch_bundle({"bundle_url": presigned, "cid": ""}, url_template="http://gw/{cid}")
    assert data == b"zip"
    assert seen["url"] == presigned
