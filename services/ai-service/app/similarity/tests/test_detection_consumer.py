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

    def reference(self) -> dict:
        return {"name": "research-corpus", "documents": 15429, "contains_prova_assets": False}


EVENT = {
    "asset_id": "a-1",
    "owner_id": "owner-A",
    "content_hash": "h" * 64,
    "cid": "QmX",
}


def clean_scan(files=(), skipped=None, partial=False, files_limited=0, **fps):
    return ScanResult(
        files=list(files),
        skipped=dict(skipped or {}),
        partial=partial,
        elapsed_ms=5,
        files_limited=files_limited,
        query_rare_fps=fps.get("query_rare_fps", {}),
        doc_rare_fps=fps.get("doc_rare_fps", {}),
    )


def fetch_ok(event, **_):
    return b"PK\x03\x04fakezip"


def compared(path="a.java", lang="java", level="safe", score=0.0):
    return FileResult(
        path=path, lang=lang, size=10, score=score, level=level, is_suspect=False, matched_doc=None,
    )


def run(scan):
    return handle_asset_uploaded(EVENT, FakeEngine(scan), fetch=fetch_ok)


def test_clean_bundle_passes():
    out = run(clean_scan([compared()]))
    assert out["verdict"] == policy.PASS
    assert out["level"] == "very_low"
    assert out["asset_id"] == "a-1"
    assert out["cid"] == "QmX"  # passthrough for blockchain-service
    assert out["error"] is None
    assert out["summary"]["files_scanned"] == 1


# --- coverage: a result says what was compared (D-10, D-12) -------------------
def test_zero_compared_is_not_covered_and_never_pass():
    out = run(clean_scan(skipped={"not_source_ext": 11}))
    assert (out["verdict"], out["level"]) == ("NOT_COVERED", "")
    assert out["summary"]["coverage"] == {
        "status": "none", "files_total": 11, "files_compared": 0, "files_limited": 0,
        "skipped": {"not_source_ext": 11}, "languages": {},
        "reference": {"name": "research-corpus", "documents": 15429, "contains_prova_assets": False},
    }


def test_empty_archive_is_not_covered():
    assert run(clean_scan())["verdict"] == "NOT_COVERED"


def test_all_files_compared_is_full():
    out = run(clean_scan([compared(), compared("b.go", "go")]))
    c = out["summary"]["coverage"]
    assert (c["status"], c["files_total"], c["files_compared"]) == ("full", 2, 2)
    assert c["languages"] == {"go": 1, "java": 1}


def test_unsupported_files_make_partial():
    c = run(clean_scan([compared()], skipped={"not_source_ext": 3}))["summary"]["coverage"]
    assert (c["status"], c["files_total"], c["files_compared"]) == ("partial", 4, 1)


def test_budget_spent_is_partial():
    assert run(clean_scan([compared()], partial=True))["summary"]["coverage"]["status"] == "partial"


def test_truncated_file_is_partial():
    out = run(clean_scan([compared()], files_limited=1))
    assert out["summary"]["coverage"]["status"] == "partial"


def test_low_band_without_project_match_is_reported_as_low():
    assert run(clean_scan([compared(level="low", score=0.35)]))["level"] == "low"


def test_error_verdict_has_no_coverage():
    out = handle_asset_uploaded(EVENT, FakeEngine(exc=ValueError("x")), fetch=fetch_ok)
    assert out["verdict"] == "ERROR" and "summary" not in out


def test_payload_never_says_safe():
    for scan in (clean_scan(), clean_scan([compared()]), clean_scan([compared(level="low")])):
        assert '"safe"' not in json.dumps(run(scan))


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
