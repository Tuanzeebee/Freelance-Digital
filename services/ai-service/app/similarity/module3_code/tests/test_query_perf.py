"""Serving-path guarantees: huge uploads stay fast and partial reuse is caught."""
import time

import pytest

from src import config

pytestmark = pytest.mark.skipif(
    not (config.INDEX_DIR / "lsh.pkl").is_file(),
    reason="index not built — run src.pipeline.index_build",
)

FILLER_UNIT = """
class Filler%d {
    int compute%d(int x) { int acc = %d; for (int i = 0; i < x; i++) { acc += i %% 7; } return acc; }
}
"""


@pytest.fixture(scope="module")
def engine():
    from src.pipeline.query import QueryEngine

    return QueryEngine()


@pytest.fixture(scope="module")
def indexed_java_text(engine):
    # rebuild the source text of one indexed java doc from its stored stream
    for did, doc in engine.docs.items():
        if doc["lang"] == "java" and 400 <= len(doc["tok"]) <= 2000:
            path = config.ROOT / doc["path"]
            if path.is_file():
                return path.read_text(encoding="utf-8", errors="replace")
    pytest.skip("no suitable indexed java file on disk")


def _big_filler(n_units: int) -> str:
    return "\n".join(FILLER_UNIT % (i, i, i) for i in range(n_units))


def test_huge_upload_finishes_within_budget_envelope(engine):
    huge = _big_filler(3000)  # ~300KB of synthetic, non-plagiarized java
    t0 = time.perf_counter()
    r = engine.check(huge, "java")
    elapsed = time.perf_counter() - t0
    # budget (3s) + pre/post-processing headroom; baseline was minutes
    assert elapsed < 20, f"huge check took {elapsed:.1f}s"
    assert len(r["matched_spans"]) <= config.MAX_SPANS
    assert r["meta"]["window_mode"] is True


def test_partial_reuse_inside_huge_upload_is_flagged(engine, indexed_java_text):
    # a copied corpus file buried inside a big unrelated upload must be caught
    query = _big_filler(1200) + "\n" + indexed_java_text + "\n" + _big_filler(300)
    r = engine.check(query, "java")
    assert r["meta"]["window_mode"] is True
    assert r["score"] >= 0.8, f"buried verbatim copy scored only {r['score']}"
    assert r["is_suspect"] is True
    assert r["matched_spans"], "no evidence spans for a verbatim buried copy"


def test_spans_capped_and_ordered(engine, indexed_java_text):
    r = engine.check(indexed_java_text, "java")
    spans = r["matched_spans"]
    assert len(spans) <= config.MAX_SPANS
    assert all(s["a"][0] <= s["a"][1] and s["b"][0] <= s["b"][1] for s in spans)
