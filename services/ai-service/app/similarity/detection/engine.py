"""Bridge between ai-service and the Module 3 engine (module3_code/).

Module 3 is a self-contained project rooted at module3_code/ with `from src...`
imports, so it is loaded by inserting that directory on sys.path — the engine
code itself is NOT modified (its §13 contract stays intact: `is_suspect`,
never `is_violation`).

All module3 imports are deferred into functions so that unit tests of the
policy/aggregation layers run without module3's dependencies (datasketch, a
built index) installed.
"""
from __future__ import annotations

import sys
import time
from dataclasses import dataclass, field
from pathlib import Path
from threading import Lock

MODULE3_DIR = Path(__file__).resolve().parent.parent / "module3_code"

# Cap evidence payloads: spans per file kept in detection results.
MAX_SPANS_PER_FILE = 20

# What a similarity result never proves, whatever its level.
DOES_NOT_PROVE = ("originality", "comparison_with_prova_assets", "comparison_with_the_web", "code_safety")

# Module 3 names its lowest band "safe". The band only says that the similarity
# score is small, so that word never leaves this service.
_PUBLIC_LEVEL = {"safe": "very_low"}


def public_level(level: str) -> str:
    return _PUBLIC_LEVEL.get(level, level)


def _bootstrap() -> None:
    p = str(MODULE3_DIR)
    if p not in sys.path:
        sys.path.insert(0, p)


@dataclass
class FileResult:
    """Best corpus match for one source file inside the uploaded bundle."""

    path: str
    lang: str
    size: int
    score: float
    level: str
    is_suspect: bool
    matched_doc: str | None  # corpus doc id of the best match
    matched_spans: list = field(default_factory=list)


@dataclass
class ScanResult:
    files: list[FileResult]  # compared with the reference, and only those
    skipped: dict[str, int]  # every other file of the bundle, by reason
    partial: bool
    elapsed_ms: int
    files_limited: int = 0  # compared, but a token or time cap cut the comparison short
    # Rare-fingerprint sets backing project-level containment (ADR-002 §2.2b):
    # only computed for files at level >= medium — safe/low files contribute
    # no copying evidence and skipping them avoids a second normalize pass
    # over the whole bundle.
    query_rare_fps: dict[str, set[int]] = field(default_factory=dict)
    doc_rare_fps: dict[str, set[int]] = field(default_factory=dict)

    @property
    def files_total(self) -> int:
        return len(self.files) + sum(self.skipped.values())


def project_of(doc_id: str) -> str:
    """Project key of a corpus doc. Platform assets are indexed as
    "<asset_id>::<path>"; legacy dataset docs have no separator and count as
    one single-file project each."""
    return doc_id.split("::", 1)[0]


class DetectionEngine:
    """QueryEngine + zip scanning, packaged for the consumer and the router."""

    def __init__(self) -> None:
        _bootstrap()
        from src import config
        from src.frontend import registry

        # module3 degrades to regex tokens when a grammar is missing, which is
        # right for one exotic language but blinds the whole engine when the
        # tree-sitter pack itself is absent: the index never matches regex
        # tokens. Refuse to serve rather than pass copied code as "safe".
        if registry.get_parser("java") is None:
            raise RuntimeError("tree-sitter grammars unavailable: install tree-sitter-language-pack")
        from src.pipeline.query import QueryEngine

        self.config = config
        self.qe = QueryEngine()

    # -- info ----------------------------------------------------------------
    def status(self) -> dict:
        return {
            "index_loaded": True,
            "indexed_docs": len(self.qe.docs),
            "supported_langs": sorted(set(self.config.EXT_LANG.values())),
            "decision_threshold": self.config.decision_threshold(),
        }

    def level_of(self, score: float) -> str:
        return self.config.similarity_level(score)

    def reference(self) -> dict:
        """What files are compared with. No Prova asset is ever indexed (the index is
        the research corpus), so a clean result says nothing about other sellers (VS-1)."""
        return {
            "name": "research-corpus",
            "documents": len(self.qe.docs),
            "contains_prova_assets": False,
        }

    def check(self, text: str, lang: str) -> dict:
        r = self.qe.check(text, lang)
        reason = self._not_compared(text, lang, r)
        # Same words as asset-service's report. "full" would need a reference that holds
        # Prova assets (VS-1), so a comparison is partial at best today.
        not_checked = ["whole_check"] if reason else ["prova_catalogue"]
        if not reason and _limited(r):
            not_checked.append("input_over_limit")
        return {
            **r,
            "level": "not_compared" if reason else public_level(r["level"]),
            "coverage": {
                "status": "none" if reason else "partial",
                "reason": reason,
                "reference": self.reference(),
            },
            "not_checked": not_checked,
            "does_not_prove": list(DOES_NOT_PROVE),
        }

    def _not_compared(self, text: str, lang: str, result: dict) -> str | None:
        """Why the engine had nothing to compare for this file, or None when it compared.
        A found match is a comparison; only the "nothing found" answers need a look."""
        if result["matched_source"] is not None:
            return None
        if not any(d["lang"] == lang for d in self.qe.docs.values()):
            return "no_reference_for_language"
        from src.frontend.normalize import normalize

        # below one k-gram the engine only has a degenerate whole-file fingerprint
        return "too_short" if len(normalize(text, lang)[0]) < self.config.WINNOW_K else None

    # -- bundle scan -----------------------------------------------------------
    def scan(self, data: bytes) -> ScanResult:
        """Scan a zip bundle: per-file best match + rare-fp sets for the
        project-level aggregation. Raises ValueError on an invalid archive
        (zip_scan's guards)."""
        _bootstrap()
        from src.core.winnow import fingerprint_set, winnow
        from src.frontend.normalize import normalize
        from src.pipeline.zip_scan import scan_zip

        t0 = time.perf_counter()
        files, skipped = scan_zip(data)
        budget_s = self.config.ZIP_TOTAL_BUDGET_MS / 1000
        cutoff = self.config.boilerplate_cutoff()

        results: list[FileResult] = []
        query_fps: dict[str, set[int]] = {}
        doc_fps: dict[str, set[int]] = {}
        partial = False
        limited = 0

        for i, sf in enumerate(files):
            if time.perf_counter() - t0 > budget_s:
                partial = True
                skipped["job_budget_exhausted"] = len(files) - i
                break
            r = self.qe.check(sf.text, sf.lang)
            reason = self._not_compared(sf.text, sf.lang, r)
            if reason:
                skipped[reason] = skipped.get(reason, 0) + 1
                continue
            limited += _limited(r)
            matched = r["matched_source"]["id"] if r["matched_source"] else None
            results.append(
                FileResult(
                    path=sf.path,
                    lang=sf.lang,
                    size=sf.size,
                    score=r["score"],
                    level=r["level"],
                    is_suspect=r["is_suspect"],
                    matched_doc=matched,
                    matched_spans=r["matched_spans"][:MAX_SPANS_PER_FILE] if r["is_suspect"] else [],
                )
            )
        # rare-fp sets for files that can support a project-level case
        for fr in results:
            if fr.matched_doc is None or _rank(fr.level) < _rank("medium"):
                continue
            sf = next(s for s in files if s.path == fr.path)
            tokens, _ = normalize(sf.text, sf.lang)
            tokens = tokens[: self.config.MAX_QUERY_TOKENS]
            fset = fingerprint_set(winnow(tokens))
            query_fps[fr.path] = self.qe._rare(fset, cutoff)
            if fr.matched_doc not in doc_fps:
                doc_fps[fr.matched_doc] = self.qe._rare(
                    self.qe.index.fps[fr.matched_doc], cutoff
                )

        return ScanResult(
            files=results,
            skipped=dict(skipped),
            partial=partial,
            elapsed_ms=round((time.perf_counter() - t0) * 1000),
            files_limited=limited,
            query_rare_fps=query_fps,
            doc_rare_fps=doc_fps,
        )


def _limited(result: dict) -> bool:
    return result["meta"]["truncated_input"] or result["meta"]["budget_exhausted"]


_LEVELS = ("safe", "low", "medium", "high", "very_high")


def _rank(level: str) -> int:
    return _LEVELS.index(level) if level in _LEVELS else 0


# -- lazy shared instance -------------------------------------------------------
_engine: DetectionEngine | None = None
_engine_lock = Lock()


def get_engine() -> DetectionEngine:
    """Shared engine for the router and the consumer. Raises if the index is
    missing or module3 deps are absent — callers decide how to degrade."""
    global _engine
    with _engine_lock:
        if _engine is None:
            _engine = DetectionEngine()
        return _engine
