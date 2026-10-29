"""ZIP upload: in-memory scan filters, safety guards, and the async job flow."""
import io
import time
import zipfile

import pytest

from src import config
from src.pipeline.zip_scan import scan_zip

JAVA_OK = "public class A { public static void main(String[] a) { int x = 1; x += 2; System.out.println(x); } }"


def make_zip(entries: dict[str, bytes]) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        for name, content in entries.items():
            zf.writestr(name, content)
    return buf.getvalue()


# ---------------------------------------------------------------- scan_zip --
def test_nested_dirs_recursed_and_junk_filtered():
    files, stats = scan_zip(
        make_zip(
            {
                "proj/src/main/java/deep/nested/A.java": JAVA_OK.encode(),
                "proj/lib/util.py": b"def f():\n    return 41 + 1\n",
                "proj/node_modules/lodash/x.js": b"var a = 1;",
                "proj/build/Gen.java": JAVA_OK.encode(),
                "proj/.git/config.py": b"x = 1",
                "proj/assets/logo.png": b"\x89PNG fake",
                "proj/app.exe": b"MZ fake binary",
                "proj/bundle.min.js": b"var a=1;",
                "proj/empty.java": b"",
                "README.md": b"# doc",
            }
        )
    )
    kept = {f.path for f in files}
    assert kept == {"proj/src/main/java/deep/nested/A.java", "proj/lib/util.py"}
    assert {f.lang for f in files} == {"java", "python"}
    assert stats["skipped_dir"] == 3  # node_modules + build + .git
    assert stats["not_source_ext"] == 3  # png + exe + md
    assert stats["minified"] == 1
    assert stats["empty"] == 1


def test_binary_content_with_source_extension_skipped():
    files, stats = scan_zip(make_zip({"a.java": b"class A {\x00\x01\x02}"}))
    assert files == []
    assert stats["binary"] == 1


def test_unsafe_paths_skipped():
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr("../evil.java", JAVA_OK)
        zf.writestr("/abs.java", JAVA_OK)
        zf.writestr("ok.java", JAVA_OK)
    files, stats = scan_zip(buf.getvalue())
    assert [f.path for f in files] == ["ok.java"]
    assert stats["unsafe_path"] == 2


def test_not_a_zip_rejected():
    with pytest.raises(ValueError, match="not a valid ZIP"):
        scan_zip(b"public class NotAZip {}")


def test_zip_bomb_rejected_by_declared_size(monkeypatch):
    monkeypatch.setattr(config, "ZIP_MAX_UNCOMPRESSED_BYTES", 1000)
    with pytest.raises(ValueError, match="zip bomb"):
        scan_zip(make_zip({"a.java": b"x" * 2000}))


def test_member_over_cap_skipped(monkeypatch):
    monkeypatch.setattr(config, "ZIP_MAX_MEMBER_BYTES", 100)
    files, stats = scan_zip(make_zip({"big.java": b"a" * 200, "ok.java": JAVA_OK.encode()}))
    assert [f.path for f in files] == ["ok.java"]
    assert stats["too_large_member"] == 1


def test_file_count_cap(monkeypatch):
    monkeypatch.setattr(config, "ZIP_MAX_FILES", 3)
    files, stats = scan_zip(
        make_zip({f"f{i}.java": (JAVA_OK + str(i)).encode() for i in range(5)})
    )
    assert len(files) == 3
    assert stats["over_file_limit"] == 2


# ------------------------------------------------------------- API job flow --
needs_index = pytest.mark.skipif(
    not (config.INDEX_DIR / "lsh.pkl").is_file(),
    reason="index not built — run src.pipeline.index_build",
)


@pytest.fixture(scope="module")
def client():
    from fastapi.testclient import TestClient

    from src.api.app import app

    with TestClient(app) as c:
        yield c


def _poll(client, job_id, timeout_s=90):
    deadline = time.time() + timeout_s
    while time.time() < deadline:
        body = client.get(f"/check/zip/{job_id}").json()
        assert body["success"] is True
        if body["data"]["status"] in ("done", "failed"):
            return body["data"]
        time.sleep(0.3)
    pytest.fail("zip job did not finish in time")


@needs_index
def test_zip_job_end_to_end(client):
    corpus_file = None  # a real indexed file -> guaranteed suspect
    from src.api.app import engine

    for doc in engine.docs.values():
        p = config.ROOT / doc["path"]
        if doc["lang"] == "java" and 300 <= len(doc["tok"]) <= 2000 and p.is_file():
            corpus_file = p.read_text(encoding="utf-8", errors="replace")
            break
    if not corpus_file:
        # The index ships as a runtime artifact; the CodeNet corpus it was built from is
        # raw data that only exists on a dev machine.
        pytest.skip("no indexed java file on disk (CodeNet corpus is local raw data)")

    payload = make_zip(
        {
            "repo/src/copied/Stolen.java": corpus_file.encode(),
            "repo/src/original/Clean.java": JAVA_OK.encode(),
            "repo/node_modules/junk.js": b"var x = 0;",
            "repo/logo.png": b"\x89PNG fake",
        }
    )
    r = client.post("/check/zip", files={"file": ("repo.zip", payload, "application/zip")})
    assert r.status_code == 202
    data = r.json()["data"]
    assert data["poll"] == f"/check/zip/{data['job_id']}"

    final = _poll(client, data["job_id"])
    assert final["status"] == "done"
    res = final["result"]
    assert final["progress"]["done"] == final["progress"]["total"] == 2
    assert res["summary"]["files_scanned"] == 2
    assert res["summary"]["suspects"] >= 1
    assert res["skipped"]["skipped_dir"] == 1 and res["skipped"]["not_source_ext"] == 1
    top = res["files"][0]  # suspects sorted first
    assert top["path"] == "repo/src/copied/Stolen.java"
    assert top["is_suspect"] is True and top["matched_source"] is not None
    assert top["matched_spans"], "suspect file must carry evidence spans"
    assert "is_violation" not in str(final)  # §13 holds for batch results too


@needs_index
def test_zip_rejects_non_zip_and_multi_file(client):
    r = client.post("/check/zip", files={"file": ("a.java", JAVA_OK.encode(), "text/x-java")})
    assert r.status_code == 400

    payload = make_zip({"a.java": JAVA_OK.encode()})
    r = client.post(
        "/check/zip",
        files=[("file", ("a.zip", payload, "application/zip")),
               ("file", ("b.zip", payload, "application/zip"))],
    )
    assert r.status_code == 400
    assert "exactly one" in r.json()["error"]


@needs_index
def test_zip_over_size_cap_rejected(client, monkeypatch):
    monkeypatch.setattr(config, "ZIP_MAX_BYTES", 1000)
    import os

    payload = make_zip({"a.java": os.urandom(2000)})  # incompressible -> stays >1KB
    assert len(payload) > 1000
    r = client.post("/check/zip", files={"file": ("big.zip", payload, "application/zip")})
    assert r.status_code == 400
    assert "cap" in r.json()["error"]


@needs_index
def test_corrupt_zip_fails_job_gracefully(client):
    # magic bytes pass ("PK") but the archive is truncated -> job must fail
    # with a clear error, not hang or crash the worker
    r = client.post("/check/zip", files={"file": ("x.zip", b"PK\x03\x04garbage", "application/zip")})
    assert r.status_code == 202
    final = _poll(client, r.json()["data"]["job_id"])
    assert final["status"] == "failed"
    assert "ZIP" in final["error"] or "zip" in final["error"]


@needs_index
def test_unknown_job_404(client):
    assert client.get("/check/zip/deadbeef00000000").status_code == 404
