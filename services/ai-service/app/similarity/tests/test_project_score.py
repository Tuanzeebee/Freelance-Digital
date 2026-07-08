"""Project-level containment + greedy file pairing (ADR-002 §2.2b)."""
from dataclasses import dataclass, field

from app.similarity.detection.project_score import aggregate, rank


@dataclass
class F:
    path: str
    score: float
    level: str
    matched_doc: str | None
    is_suspect: bool = True
    matched_spans: list = field(default_factory=list)


def level_of(score: float) -> str:
    """Band function mirroring module3's shape (t=0.445)."""
    if score >= 0.80:
        return "very_high"
    if score >= 0.595:
        return "high"
    if score >= 0.445:
        return "medium"
    if score >= 0.31:
        return "low"
    return "safe"


def project_of(doc_id: str) -> str:
    return doc_id.split("::", 1)[0]


def test_containment_is_measured_against_victim_side():
    # Victim X has 10 rare fps; the upload contains 8 of them (across 2 files)
    # plus plenty of its own — containment must not be diluted by B's extras.
    files = [
        F("b/a.py", 0.7, "high", "X::src/a.py"),
        F("b/b.py", 0.6, "high", "X::src/b.py"),
    ]
    query_fps = {"b/a.py": {1, 2, 3, 4, 100, 101}, "b/b.py": {5, 6, 7, 8, 200, 201, 202}}
    doc_fps = {"X::src/a.py": {1, 2, 3, 4, 9}, "X::src/b.py": {5, 6, 7, 8, 10}}

    [m] = aggregate(files, query_fps, doc_fps, project_of, level_of)
    assert m.project == "X"
    assert m.containment == 0.8  # 8 of X's 10 rare fps present in B
    assert len(m.file_pairs) == 2


def test_many_medium_files_escalate_via_containment():
    # No single file is high, but together they cover 100% of X → level must
    # escalate above the per-file band.
    files = [F(f"b/{i}.py", 0.5, "medium", f"X::{i}.py") for i in range(4)]
    query_fps = {f"b/{i}.py": {i * 10 + j for j in range(10)} for i in range(4)}
    doc_fps = {f"X::{i}.py": {i * 10 + j for j in range(10)} for i in range(4)}

    [m] = aggregate(files, query_fps, doc_fps, project_of, level_of)
    assert m.containment == 1.0
    assert m.level == "very_high"
    assert m.best_file_level == "medium"


def test_single_copied_file_still_flags_project():
    # One wholesale-copied file among unrelated ones: containment of X is high
    # but even if it were low, best_file_level must carry the project level.
    files = [F("b/copy.py", 0.95, "very_high", "X::orig.py")]
    query_fps = {"b/copy.py": {1, 2, 3}}
    doc_fps = {"X::orig.py": {1, 2, 3, 4, 5, 6, 7, 8, 9, 10}}

    [m] = aggregate(files, query_fps, doc_fps, project_of, level_of)
    assert m.containment == 0.3
    assert m.level == "very_high"  # max(best_file_level, band(containment))


def test_greedy_pairing_one_victim_file_matched_once():
    # Two upload files hit the same victim doc — only the stronger pair stays.
    files = [
        F("b/x1.py", 0.9, "very_high", "X::orig.py"),
        F("b/x2.py", 0.6, "high", "X::orig.py"),
    ]
    query_fps = {"b/x1.py": {1}, "b/x2.py": {2}}
    doc_fps = {"X::orig.py": {1, 2}}

    [m] = aggregate(files, query_fps, doc_fps, project_of, level_of)
    assert len(m.file_pairs) == 1
    assert m.file_pairs[0]["upload_path"] == "b/x1.py"


def test_safe_and_low_files_do_not_create_matches():
    files = [
        F("b/a.py", 0.2, "safe", "X::a.py", is_suspect=False),
        F("b/b.py", 0.35, "low", "Y::b.py", is_suspect=False),
        F("b/c.py", 0.0, "safe", None, is_suspect=False),
    ]
    assert aggregate(files, {}, {}, project_of, level_of) == []


def test_matches_sorted_strongest_first():
    files = [
        F("b/1.py", 0.5, "medium", "WEAK::1.py"),
        F("b/2.py", 0.9, "very_high", "STRONG::2.py"),
    ]
    query_fps = {"b/1.py": {1}, "b/2.py": {2}}
    doc_fps = {"WEAK::1.py": {1, 9, 8, 7}, "STRONG::2.py": {2}}

    matches = aggregate(files, query_fps, doc_fps, project_of, level_of)
    assert [m.project for m in matches] == ["STRONG", "WEAK"]
    assert rank(matches[0].level) > rank(matches[1].level)
