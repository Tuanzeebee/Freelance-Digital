"""What the similarity engine really compared. A scan that compared nothing must
never look like a clean scan (verified marketplace D-12)."""
import io
import zipfile

from app.similarity.detection import engine
from app.similarity.detection.engine import DetectionEngine

JAVA = "class A { int add(int a, int b) { int c = a + b; return c * 2; } }\n"


class FakeQE:
    """Reference index with Java documents only; answers like QueryEngine.check."""

    def __init__(self, level="safe", matched=None, **meta):
        self.docs = {"d1": {"lang": "java"}, "d2": {"lang": "java"}}
        self._out = {
            "score": 0.0, "level": level, "matched_source": matched, "matched_spans": [],
            "tier": 3, "is_suspect": False,
            "meta": {"truncated_input": False, "budget_exhausted": False, **meta},
        }

    def check(self, text, lang):
        return {**self._out, "meta": dict(self._out["meta"])}


def make_engine(qe=None):
    engine._bootstrap()
    from src import config

    e = object.__new__(DetectionEngine)
    e.config = config
    e.qe = qe or FakeQE()
    return e


def bundle(files: dict[str, str]) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        for name, text in files.items():
            z.writestr(name, text)
    return buf.getvalue()


def test_only_unsupported_files_compare_nothing():
    scan = make_engine().scan(bundle({"a.png": "x", "b.tsx": "export default 1", "c.dart": "void main(){}"}))
    assert scan.files == []
    assert scan.files_total == 3
    assert scan.skipped == {"not_source_ext": 3}


def test_every_entry_is_counted_once():
    scan = make_engine().scan(bundle({"a.java": JAVA, "b.png": "x", "c.java": ""}))
    assert scan.files_total == 3
    assert len(scan.files) == 1
    assert scan.skipped == {"not_source_ext": 1, "empty": 1}


def test_language_missing_from_the_reference_is_not_a_comparison():
    scan = make_engine().scan(bundle({"a.py": "def add(a, b):\n    c = a + b\n    return c * 2\n"}))
    assert scan.files == []
    assert scan.skipped == {"no_reference_for_language": 1}


def test_file_too_short_to_fingerprint_is_not_a_comparison():
    scan = make_engine().scan(bundle({"a.java": "// only a comment\n"}))
    assert scan.files == []
    assert scan.skipped == {"too_short": 1}


def test_truncated_or_capped_comparison_is_reported():
    scan = make_engine(FakeQE(truncated_input=True)).scan(bundle({"a.java": JAVA}))
    assert len(scan.files) == 1 and scan.files_limited == 1
    scan = make_engine(FakeQE(budget_exhausted=True)).scan(bundle({"a.java": JAVA}))
    assert scan.files_limited == 1


def test_reference_names_the_corpus_and_excludes_prova():
    assert make_engine().reference() == {
        "name": "research-corpus", "documents": 2, "contains_prova_assets": False,
    }


# --- single file check (router and x402) -------------------------------------
def test_check_without_match_is_very_low_not_safe():
    out = make_engine().check(JAVA, "java")
    assert out["level"] == "very_low"
    # same word as the asset report: never "full" while the reference has no Prova asset
    assert out["coverage"]["status"] == "partial"
    assert out["not_checked"] == ["prova_catalogue"]
    assert out["coverage"]["reference"]["contains_prova_assets"] is False
    assert "originality" in out["does_not_prove"]


def test_check_that_compared_nothing_says_so():
    for text, lang, reason in (
        ("// c\n", "java", "too_short"),
        ("def add(a, b):\n    c = a + b\n    return c\n", "python", "no_reference_for_language"),
    ):
        out = make_engine().check(text, lang)
        assert out["level"] == "not_compared"
        assert out["coverage"]["status"] == "none"
        assert out["coverage"]["reason"] == reason
        assert out["not_checked"] == ["whole_check"]


def test_check_truncated_is_partial():
    out = make_engine(FakeQE(truncated_input=True)).check(JAVA, "java")
    assert out["coverage"]["status"] == "partial"
    assert out["not_checked"] == ["prova_catalogue", "input_over_limit"]


def test_check_keeps_match_levels_and_fields():
    out = make_engine(FakeQE(level="high", matched={"id": "d1"})).check(JAVA, "java")
    assert out["level"] == "high"
    for key in ("score", "matched_source", "matched_spans", "tier", "is_suspect", "meta"):
        assert key in out
