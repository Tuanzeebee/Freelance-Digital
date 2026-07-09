"""Project-level aggregation (ADR-002 §2.2b / LARGE_SCALE §1.3).

Per-file scores alone under-state a project copy spread across many files and
over-state one shared idiom. This module gộp per-file matches into per-project
cases:

  containment(X) = |rare_fp(B) ∩ rare_fp(X)| / |rare_fp(X)|

with B = the uploaded bundle, X = a matched corpus project — containment theo
phía bị hại X: how much of X's distinctive content is present in B, not
diluted by whatever B adds on top. File weighting is implicit: bigger files
carry more fingerprints.

Pure functions over plain data — no module3 imports — so the math is unit
tested without an index.
"""
from __future__ import annotations

from dataclasses import dataclass, field

LEVELS = ("safe", "low", "medium", "high", "very_high")


def rank(level: str) -> int:
    return LEVELS.index(level) if level in LEVELS else 0


@dataclass
class ProjectMatch:
    project: str
    containment: float
    # greedy file pairing, best score first; mỗi file nạn nhân ghép tối đa
    # 1 file upload (LARGE_SCALE §1.3)
    file_pairs: list[dict] = field(default_factory=list)
    best_file_level: str = "safe"
    best_file_score: float = 0.0
    level: str = "safe"


def aggregate(
    files,
    query_rare_fps: dict[str, set[int]],
    doc_rare_fps: dict[str, set[int]],
    project_of,
    level_of,
) -> list[ProjectMatch]:
    """Group per-file results into per-project matches, strongest first.

    files          : iterable with .path/.score/.level/.matched_doc
    query_rare_fps : upload-file path -> rare fingerprint set
    doc_rare_fps   : corpus doc id   -> rare fingerprint set
    project_of     : corpus doc id   -> project key
    level_of       : score -> band (module3's calibrated similarity_level)

    A project's level escalates to the max of (a) its best single-file level —
    one wholesale-copied file in a big upload must still flag — and (b) the
    band of its containment — many medium files that jointly cover X must
    escalate even if no single file is high.
    """
    matched = [f for f in files if f.matched_doc is not None and rank(f.level) >= rank("medium")]
    if not matched:
        return []

    # Greedy pairing: strongest evidence claims the victim file first.
    by_project: dict[str, ProjectMatch] = {}
    claimed_docs: set[str] = set()
    for f in sorted(matched, key=lambda f: (-f.score, f.path)):
        project = project_of(f.matched_doc)
        pm = by_project.setdefault(project, ProjectMatch(project=project, containment=0.0))
        if f.matched_doc not in claimed_docs:
            claimed_docs.add(f.matched_doc)
            pm.file_pairs.append(
                {"upload_path": f.path, "matched_doc": f.matched_doc, "score": f.score}
            )
        if f.score > pm.best_file_score:
            pm.best_file_score = f.score
            pm.best_file_level = f.level

    # Containment per project over the union of its victim docs' rare fps.
    bundle_fps: set[int] = set()
    for fps in query_rare_fps.values():
        bundle_fps |= fps
    for pm in by_project.values():
        victim_fps: set[int] = set()
        for doc, fps in doc_rare_fps.items():
            if project_of(doc) == pm.project:
                victim_fps |= fps
        pm.containment = (
            round(len(bundle_fps & victim_fps) / len(victim_fps), 4) if victim_fps else 0.0
        )
        pm.level = max(pm.best_file_level, level_of(pm.containment), key=rank)

    return sorted(by_project.values(), key=lambda p: (-rank(p.level), -p.containment, p.project))
