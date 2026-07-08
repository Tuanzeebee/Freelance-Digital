"""Score fusion + tier logic (spec §2, §9).

tier 3 = AST + token + winnow (grammar available)
tier 2 = token + winnow only (regex fallback front-end / no grammar)

Weights come from config (INIT values; the decision threshold and any weight
retuning happen on the validation split in Phase D, never on test).
The output score is a SIMILARITY, not a violation verdict (§0, §13).
"""
from __future__ import annotations

from dataclasses import dataclass

from src import config
from src.core.ast_sim import ast_similarity
from src.core.token_sim import token_similarity
from src.core.winnow import Fingerprint, fingerprint_set
from src.frontend.normalize import Token


@dataclass(frozen=True)
class PairScore:
    score: float
    winnow: float
    token: float
    ast: float | None
    tier: int
    blocks: list  # token matching blocks, consumed by spans.py


def winnow_jaccard(fps_a: list[Fingerprint], fps_b: list[Fingerprint]) -> float:
    sa, sb = fingerprint_set(fps_a), fingerprint_set(fps_b)
    if not sa or not sb:
        return 0.0
    return len(sa & sb) / len(sa | sb)


def fuse(winnow: float, token: float, ast: float | None) -> tuple[float, int]:
    # tuned-on-validation weights when available (falls back to INIT); the
    # tier-2 case renormalizes the token/winnow shares of the same weights so
    # both tiers stay consistent with the tuned decision threshold
    w = config.fusion_weights()
    if ast is not None:
        return w["ast"] * ast + w["token"] * token + w["winnow"] * winnow, 3
    denom = w["token"] + w["winnow"]
    return (w["token"] * token + w["winnow"] * winnow) / denom, 2


def score_pair(
    text_a: str,
    text_b: str,
    lang: str,
    tokens_a: list[Token],
    tokens_b: list[Token],
    fps_a: list[Fingerprint],
    fps_b: list[Fingerprint],
) -> PairScore:
    wn = winnow_jaccard(fps_a, fps_b)
    tok, blocks = token_similarity(tokens_a, tokens_b)
    ast = ast_similarity(text_a, text_b, lang)
    fused, tier = fuse(wn, tok, ast)
    return PairScore(score=fused, winnow=wn, token=tok, ast=ast, tier=tier, blocks=blocks)
