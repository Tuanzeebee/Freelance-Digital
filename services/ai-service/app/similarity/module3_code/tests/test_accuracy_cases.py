"""End-to-end ACCURACY cases on the serving path (after the speed work).

Each test is a realistic upload scenario:
  - verbatim copy buried at the very END of a multi-MB upload (the exact spot
    the old input-truncation bug made invisible);
  - identifier-RENAMED copy buried mid-file (normalization invariance E2E);
  - big clean upload must NOT be flagged (false-accusation guard);
  - language isolation (java corpus must not answer a python query);
  - multi-language smoke (c / cpp / python paths work end-to-end);
  - metric floors from reports/eval_tier1.json (regression guard).
"""
import json

import pytest

from src import config

pytestmark = pytest.mark.skipif(
    not (config.INDEX_DIR / "lsh.pkl").is_file(),
    reason="index not built — run src.pipeline.index_build",
)


def _clean_filler(n_units: int, salt: str = "") -> str:
    return "\n".join(
        f"class Zz{salt}{i} {{ long f{i}(long x) {{ long a = {i * 3 + 1}; "
        f"for (long j = 2; j < x; j += {i % 5 + 2}) {{ a ^= j * {i % 11 + 3}; }} return a; }} }}"
        for i in range(n_units)
    )


@pytest.fixture(scope="module")
def engine():
    from src.pipeline.query import QueryEngine

    return QueryEngine()


def _indexed_text(engine, lang, lo=300, hi=3000):
    for did, doc in engine.docs.items():
        if doc["lang"] == lang and lo <= len(doc["tok"]) <= hi:
            path = config.ROOT / doc["path"]
            if path.is_file():
                return did, path.read_text(encoding="utf-8", errors="replace")
    pytest.skip(f"no suitable indexed {lang} file on disk")


@pytest.fixture(scope="module")
def java_doc(engine):
    return _indexed_text(engine, "java")


def test_verbatim_copy_at_end_of_huge_upload(engine, java_doc):
    # the old MAX_QUERY_TOKENS=200k truncation made exactly this invisible
    _, copied = java_doc
    filler = _clean_filler(12000, "e")  # ~2.5MB, far beyond the old cutoff
    filler_lines = filler.count("\n") + 1
    r = engine.check(filler + "\n" + copied, "java")
    assert r["meta"]["truncated_input"] is False
    assert r["is_suspect"] is True, f"copy at END missed (score={r['score']})"
    assert r["score"] >= 0.5
    # evidence must point INTO the copied tail region, not the filler
    assert any(s["a"][0] >= filler_lines for s in r["matched_spans"]), (
        "no span maps to the copied region at the end of the upload"
    )


def test_renamed_copy_buried_mid_file_is_flagged(engine, java_doc):
    # rename every identifier (ablation transform) then bury it mid-upload:
    # detection must survive the combination of obfuscation + window mode
    from src.pipeline.ablation import rename_identifiers

    _, copied = java_doc
    disguised = rename_identifiers(copied)
    assert disguised != copied
    head = _clean_filler(7000, "m")
    tail = _clean_filler(5000, "n")
    r = engine.check(head + "\n" + disguised + "\n" + tail, "java")
    assert r["is_suspect"] is True, f"renamed buried copy missed (score={r['score']})"
    assert r["score"] >= 0.5


def test_big_clean_upload_not_flagged(engine):
    # false-accusation guard: multi-MB of original code must stay clean
    r = engine.check(_clean_filler(12000, "c"), "java")
    assert r["is_suspect"] is False, f"clean upload flagged (score={r['score']})"
    assert r["score"] < config.decision_threshold()


def test_language_isolation(engine, java_doc):
    # same-language comparison only (§1): a java text queried as python must
    # never be matched against java corpus docs
    _, java_text = java_doc
    r = engine.check(java_text, "python")
    if r["matched_source"] is not None:
        assert engine.docs[r["matched_source"]["id"]]["lang"] == "python"


@pytest.mark.parametrize("lang", ["c", "cpp", "python", "ruby", "rust", "csharp", "kotlin"])
def test_multilanguage_end_to_end(engine, lang):
    # every Tier-1 language runs the full path; excluding the doc's own index
    # entry, the result must stay well-formed and same-language
    did, text = _indexed_text(engine, lang)
    r = engine.check(text, lang, exclude_id=did)
    assert set(r) >= {"score", "matched_source", "matched_spans", "tier", "is_suspect"}
    assert 0.0 <= r["score"] <= 1.0
    if r["matched_source"] is not None:
        assert r["matched_source"]["id"] != did
        assert engine.docs[r["matched_source"]["id"]]["lang"] == lang


def test_known_plagiarized_pair_end_to_end(engine):
    # IR-Plag L1 file, own index entry excluded -> must still hit another file
    # of the same case (original or sibling level) with a suspect-level score
    target = None
    for did, doc in engine.docs.items():
        if doc["dataset"] == "irplag" and "/plagiarized/L1/" in doc["path"]:
            path = config.ROOT / doc["path"]
            if path.is_file():
                target = (did, doc, path.read_text(encoding="utf-8", errors="replace"))
                break
    if target is None:
        pytest.skip("no IR-Plag L1 file on disk")
    did, doc, text = target
    r = engine.check(text, "java", exclude_id=did)
    assert r["is_suspect"] is True
    case = doc["path"].split("/plagiarized/")[0]
    assert case in r["matched_source"]["path"], "match escaped the plagiarism case"


def test_eval_metric_floors():
    # regression guard for the ACCURACY side: optimization work must never
    # silently degrade the evaluated operating point (§6 protocol numbers)
    report_path = config.REPORTS_DIR / "eval_tier1.json"
    if not report_path.is_file():
        pytest.skip("run src.pipeline.evaluate first")
    tr = json.loads(report_path.read_text(encoding="utf-8"))["test_results"]
    assert tr["f1"] >= 0.75
    assert tr["precision@0.8"] >= 0.9
    assert tr["per_group"]["coincidental"]["flag_rate"] <= 0.2
    assert tr["per_group"]["unrelated"]["flag_rate"] <= 0.05
