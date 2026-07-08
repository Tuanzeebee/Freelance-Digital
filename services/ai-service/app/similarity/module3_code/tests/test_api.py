"""API contract tests (spec Phase C, §13)."""
import json

import pytest
from fastapi.testclient import TestClient

from src import config

pytestmark = pytest.mark.skipif(
    not (config.INDEX_DIR / "lsh.pkl").is_file(),
    reason="index not built — run src.pipeline.index_build",
)

JAVA_SNIPPET = """
public class Main {
    public static void main(String[] args) {
        for (int i = 0; i < 5; i++) { System.out.println("Welcome To Java"); }
    }
}
"""


@pytest.fixture(scope="module")
def client():
    from src.api.app import app

    with TestClient(app) as c:
        yield c


def test_health(client):
    r = client.get("/health")
    assert r.status_code == 200
    body = r.json()
    assert body["success"] is True
    assert body["data"]["index_loaded"] is True
    assert body["data"]["indexed_docs"] > 0
    assert body["meta"]["request_id"]


def test_check_json_returns_contract_schema(client):
    r = client.post("/check", json={"text": JAVA_SNIPPET, "lang": "java"})
    assert r.status_code == 200
    body = r.json()
    assert body["success"] is True
    data = body["data"]
    for key in ("score", "matched_source", "matched_spans", "tier", "is_suspect"):
        assert key in data, f"missing contract key {key}"
    assert isinstance(data["is_suspect"], bool)
    assert 0.0 <= data["score"] <= 1.0
    assert data["tier"] in (2, 3)


def test_check_never_returns_is_violation(client):
    # §13: violation is decided upstream (on-chain evidence + dispute), NEVER here
    r = client.post("/check", json={"text": JAVA_SNIPPET, "lang": "java"})
    assert "is_violation" not in json.dumps(r.json())


def test_check_multipart_upload(client):
    r = client.post(
        "/check",
        files={"file": ("Main.java", JAVA_SNIPPET.encode(), "text/x-java")},
    )
    assert r.status_code == 200
    body = r.json()
    assert body["success"] is True
    assert body["data"]["meta"]["lang"] == "java"  # inferred from filename


def test_check_empty_text_is_400(client):
    r = client.post("/check", json={"text": "   ", "lang": "java"})
    assert r.status_code == 400
    assert r.json()["success"] is False


def test_check_missing_lang_is_400(client):
    r = client.post("/check", json={"text": JAVA_SNIPPET})
    assert r.status_code == 400


def test_check_unknown_lang_still_works_via_fallback(client):
    # graceful degrade (§12): unknown language -> regex tier, no crash
    r = client.post("/check", json={"text": "fn main() void { print(1); }", "lang": "zig"})
    assert r.status_code == 200
    assert r.json()["data"]["tier"] == 2
