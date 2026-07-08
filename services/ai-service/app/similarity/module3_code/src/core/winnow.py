"""k-gram + winnowing fingerprints over normalized tokens (spec §2, §9).

Hash = hashlib.blake2b — NEVER Python's builtin hash(), which is salted per
process and would break reproducibility (§0). Guarantees any shared token run
of length >= k + w - 1 produces at least one common fingerprint (MOSS bound).

Selection (robust winnowing, rightmost minimum per window) is implemented once
in `winnow_select` over plain int arrays (numpy sliding-window, no per-k-gram
objects — a 10MB upload has millions of k-grams). `winnow` materializes
Fingerprint objects (with line/token spans for matched_spans §10) on top of it.
"""
from __future__ import annotations

import hashlib
from dataclasses import dataclass

import numpy as np

from src import config
from src.frontend.normalize import Token


@dataclass(frozen=True, slots=True)
class Fingerprint:
    hash: int  # 64-bit blake2b of the k-gram
    line_start: int  # source lines covered by the k-gram
    line_end: int
    idx_start: int = -1  # token indices covered (for window-mode alignment)
    idx_end: int = -1


def _kgram_hash(norms: tuple[str, ...]) -> int:
    digest = hashlib.blake2b(
        "\x00".join(norms).encode("utf-8"), digest_size=config.FINGERPRINT_DIGEST_SIZE
    ).digest()
    return int.from_bytes(digest, "big")


def winnow_select(
    norms: list[str], k: int = config.WINNOW_K, w: int = config.WINNOW_W
) -> tuple[list[int], list[int]]:
    """-> (k-gram start indices, hashes) of the winnowed fingerprints.

    Deterministic and identical to the object path: same blake2b input bytes,
    rightmost-minimum tie-break, consecutive duplicates collapsed.
    """
    n = len(norms)
    if n == 0:
        return [], []
    if n < k:
        # degenerate short input: one fingerprint over everything
        return [0], [_kgram_hash(tuple(norms))]

    blake2b = hashlib.blake2b
    ds = config.FINGERPRINT_DIGEST_SIZE
    nb = [s.encode("utf-8") for s in norms]
    sep = b"\x00"
    hashes = [
        int.from_bytes(blake2b(sep.join(nb[i : i + k]), digest_size=ds).digest(), "big")
        for i in range(n - k + 1)
    ]
    m = len(hashes)
    if m <= w:
        return list(range(m)), hashes

    arr = np.array(hashes, dtype=np.uint64)
    windows = np.lib.stride_tricks.sliding_window_view(arr, w)
    # rightmost occurrence of the minimum: argmin on the reversed window
    off_from_right = windows[:, ::-1].argmin(axis=1)
    idx = np.arange(m - w + 1) + (w - 1 - off_from_right)
    keep = np.empty(len(idx), dtype=bool)
    keep[0] = True
    np.not_equal(idx[1:], idx[:-1], out=keep[1:])  # winnowing idx is non-decreasing
    sel = idx[keep]
    return sel.tolist(), [hashes[i] for i in sel]


def kgram_hashes(tokens: list[Token], k: int = config.WINNOW_K) -> list[Fingerprint]:
    if not tokens:
        return []
    if len(tokens) < k:
        return [
            Fingerprint(
                _kgram_hash(tuple(t.norm for t in tokens)),
                tokens[0].line_start,
                tokens[-1].line_end,
                0,
                len(tokens) - 1,
            )
        ]
    out = []
    for i in range(len(tokens) - k + 1):
        window = tokens[i : i + k]
        out.append(
            Fingerprint(
                _kgram_hash(tuple(t.norm for t in window)),
                window[0].line_start,
                window[-1].line_end,
                i,
                i + k - 1,
            )
        )
    return out


def winnow(tokens: list[Token], k: int = config.WINNOW_K, w: int = config.WINNOW_W) -> list[Fingerprint]:
    """Winnowing (Schleimer et al.) -> Fingerprints with line + token spans."""
    if not tokens:
        return []
    sel, hashes = winnow_select([t.norm for t in tokens], k, w)
    n = len(tokens)
    out = []
    for i, h in zip(sel, hashes):
        j = min(i + k - 1, n - 1)
        out.append(Fingerprint(h, tokens[i].line_start, tokens[j].line_end, i, j))
    return out


def fingerprint_set(fps: list[Fingerprint]) -> set[int]:
    return {fp.hash for fp in fps}
