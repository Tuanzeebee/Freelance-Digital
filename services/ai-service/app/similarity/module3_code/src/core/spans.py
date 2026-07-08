"""matched_spans — human-readable evidence for a suspect pair (spec §10).

Two sources, combined:
  Stage 2 (preferred): token-alignment matching blocks mapped back to source
    lines on both sides. Precise.
  Stage 1 (fallback):  intersection of winnowing fingerprints; each shared
    k-gram knows its line span on both sides. Coarse; only added where
    Stage 2 produced no coverage.

Output: [{"a": [line_start, line_end], "b": [line_start, line_end]}, ...]
Line numbers are 1-indexed source lines of each ORIGINAL file.
"""
from __future__ import annotations

from src import config
from src.core.winnow import Fingerprint
from src.frontend.normalize import Token

# a matching block shorter than the winnowing guarantee is noise, not evidence
MIN_BLOCK_TOKENS = config.WINNOW_K + config.WINNOW_W - 1
_GAP = 1  # merge spans separated by <= 1 line


Span = dict  # {"a": [int, int], "b": [int, int]}


def _merge(spans: list[Span]) -> list[Span]:
    """Merge span pairs whose intervals touch/overlap on BOTH sides."""
    spans = sorted(spans, key=lambda s: (s["a"][0], s["a"][1], s["b"][0]))
    out: list[Span] = []
    for s in spans:
        if out:
            prev = out[-1]
            if (
                s["a"][0] <= prev["a"][1] + _GAP
                and s["b"][0] <= prev["b"][1] + _GAP
                and s["b"][1] >= prev["b"][0] - _GAP
            ):
                prev["a"][1] = max(prev["a"][1], s["a"][1])
                prev["b"][1] = max(prev["b"][1], s["b"][1])
                prev["a"][0] = min(prev["a"][0], s["a"][0])
                prev["b"][0] = min(prev["b"][0], s["b"][0])
                continue
        out.append({"a": list(s["a"]), "b": list(s["b"])})
    return out


def stage2_spans(
    blocks: list, tokens_a: list[Token], tokens_b: list[Token], min_tokens: int = MIN_BLOCK_TOKENS
) -> list[Span]:
    """Token matching blocks (i, j, size) -> merged line spans on both sides."""
    raw: list[Span] = []
    for i, j, size in blocks:
        if size < min_tokens:
            continue
        raw.append(
            {
                "a": [tokens_a[i].line_start, tokens_a[i + size - 1].line_end],
                "b": [tokens_b[j].line_start, tokens_b[j + size - 1].line_end],
            }
        )
    return _merge(raw)


def stage1_spans(fps_a: list[Fingerprint], fps_b: list[Fingerprint]) -> list[Span]:
    """Shared winnowing fingerprints -> merged coarse line spans."""
    by_hash_b: dict[int, list[Fingerprint]] = {}
    for fp in fps_b:
        by_hash_b.setdefault(fp.hash, []).append(fp)
    raw: list[Span] = []
    for fp in fps_a:
        for fb in by_hash_b.get(fp.hash, ()):
            raw.append({"a": [fp.line_start, fp.line_end], "b": [fb.line_start, fb.line_end]})
            if len(raw) >= config.MAX_STAGE1_RAW_SPANS:
                return _merge(raw)  # huge-input guard; raw is line-ordered enough to merge
    return _merge(raw)


def _coverage_index(spans: list[Span]) -> tuple[list[int], list[tuple[int, int]]]:
    """Merged disjoint a-intervals + their starts, for O(log n) overlap checks."""
    merged: list[tuple[int, int]] = []
    for a0, a1 in sorted((s["a"][0], s["a"][1]) for s in spans):
        if merged and a0 <= merged[-1][1] + 1:
            merged[-1] = (merged[-1][0], max(merged[-1][1], a1))
        else:
            merged.append((a0, a1))
    return [iv[0] for iv in merged], merged


def matched_spans(
    blocks: list,
    tokens_a: list[Token],
    tokens_b: list[Token],
    fps_a: list[Fingerprint],
    fps_b: list[Fingerprint],
    max_spans: int = config.MAX_SPANS,
) -> list[Span]:
    """Combined evidence: Stage 2 spans first, Stage 1 only where uncovered.

    Output is capped at `max_spans` (longest kept) — evidence for a human
    reviewer, not an exhaustive diff.
    """
    from bisect import bisect_right

    spans = stage2_spans(blocks, tokens_a, tokens_b)
    starts, cov = _coverage_index(spans)
    for s in stage1_spans(fps_a, fps_b):
        a0, a1 = s["a"]
        i = bisect_right(starts, a1) - 1
        if i < 0 or cov[i][1] < a0:  # no overlap with any stage-2 a-interval
            spans.append(s)
    if len(spans) > max_spans:
        spans.sort(key=lambda s: -((s["a"][1] - s["a"][0]) + (s["b"][1] - s["b"][0])))
        spans = spans[:max_spans]
    return sorted(spans, key=lambda s: (s["a"][0], s["a"][1]))
