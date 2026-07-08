"""Stage 2: AST structural similarity via tree-sitter (spec §2).

Compares the preorder sequence of NAMED node types — identifiers and literal
values are absent by construction, so this layer sees pure structure (control
flow, declarations, expressions shape). Language-dependent tier: returns None
when no grammar is available and the caller falls back to token+winnow fusion.
Never uses ast.parse (§0).
"""
from __future__ import annotations

from difflib import SequenceMatcher

from src.frontend.registry import get_parser


def structure_sequence(text: str, lang: str) -> list[str] | None:
    parser = get_parser(lang)
    if parser is None:
        return None
    try:
        tree = parser.parse(text.encode("utf-8", errors="replace"))
    except Exception:
        return None
    seq: list[str] = []
    # iterative preorder — no RecursionError on deeply nested inputs
    stack = [tree.root_node]
    while stack:
        node = stack.pop()
        if node.is_named and "comment" not in node.type:
            seq.append(node.type)
        stack.extend(reversed(node.children))
    return seq or None


def ast_similarity(text_a: str, text_b: str, lang: str) -> float | None:
    """-> structural ratio in [0,1], or None when the AST tier is unavailable."""
    seq_a = structure_sequence(text_a, lang)
    seq_b = structure_sequence(text_b, lang)
    if seq_a is None or seq_b is None:
        return None
    return SequenceMatcher(None, seq_a, seq_b, autojunk=False).ratio()
