"""Stage 2: token n-gram alignment on normalized streams (spec §2, §10).

difflib.SequenceMatcher (stdlib) over normalized token texts; returns both the
similarity ratio and the raw matching blocks, which spans.py maps back to
source lines as evidence.
"""
from __future__ import annotations

from difflib import SequenceMatcher

from src.frontend.normalize import Token


def token_similarity(tokens_a: list[Token], tokens_b: list[Token]) -> tuple[float, list]:
    """-> (ratio in [0,1], matching blocks [(i, j, size), ...])."""
    if not tokens_a or not tokens_b:
        return 0.0, []
    sm = SequenceMatcher(None, [t.norm for t in tokens_a], [t.norm for t in tokens_b], autojunk=False)
    blocks = [b for b in sm.get_matching_blocks() if b.size > 0]
    return sm.ratio(), blocks
