"""Normalize source code into a language-agnostic token stream (spec §2).

Rules:
  identifiers -> <ID>     (rename-invariant)
  literals    -> <LIT>    (value-invariant; consecutive <LIT> collapsed)
  comments    -> dropped
  keywords / operators / punctuation kept verbatim (control flow preserved)

Each token remembers its 1-indexed source line span for matched_spans (§10).
Front-end tiers: "treesitter" (grammar available) or "regex" fallback (§12).
NEVER uses ast.parse (§0) — tree-sitter only, regex otherwise.
"""
from __future__ import annotations

import re
from dataclasses import dataclass

from src.frontend.registry import get_parser


@dataclass(frozen=True, slots=True)
class Token:
    norm: str  # normalized text used for similarity
    line_start: int  # 1-indexed
    line_end: int


_ID_TYPES_SUFFIX = ("identifier", "_name")
_LIT_MARKERS = ("string", "char", "number", "integer", "float", "literal", "escape_sequence")

# Whole subtrees dropped from the token stream (FP reduction): import/package/
# include/using declarations are OBLIGATORY, near-identical across unrelated
# projects, and cluster at the top of every file — they are never evidence of
# copying. Body code is untouched.
SKIP_SUBTREE_TYPES = frozenset(
    {
        "import_declaration", "package_declaration",  # java
        "import_statement", "import_from_statement", "future_import_statement",  # python/js
        "package_clause",  # go
        "preproc_include",  # c/c++
        "using_declaration", "using_directive", "namespace_use_declaration",  # c++/c#/php
    }
)


# leaf types that are identifiers without the usual suffix: ruby constants,
# php variable/name nodes, ocaml value paths...
_ID_TYPES_EXACT = frozenset({"constant", "variable_name", "name", "hash_key_symbol"})


def _normalize_leaf(node_type: str, text: str) -> str | None:
    """Map a tree-sitter leaf to a normalized token (None = drop)."""
    if "comment" in node_type:
        return None
    if node_type.endswith(_ID_TYPES_SUFFIX) or node_type in _ID_TYPES_EXACT:
        return "<ID>"
    if any(m in node_type for m in _LIT_MARKERS) or node_type in ("true", "false", "null", "none"):
        return "<LIT>"
    # anonymous tokens (keywords, operators, punctuation): keep source text
    return text if text else node_type


def _tokens_treesitter(text: str, lang: str) -> list[Token] | None:
    parser = get_parser(lang)
    if parser is None:
        return None
    try:
        tree = parser.parse(text.encode("utf-8", errors="replace"))
    except Exception:
        return None
    src = text.encode("utf-8", errors="replace")
    tokens: list[Token] = []
    # iterative preorder (deep ASTs from huge/nested files must not blow the
    # Python recursion limit — degrade paths exist for parse errors, not crashes)
    stack = [tree.root_node]
    while stack:
        node = stack.pop()
        if node.type in SKIP_SUBTREE_TYPES:
            continue
        if node.child_count == 0:
            norm = _normalize_leaf(node.type, src[node.start_byte : node.end_byte].decode("utf-8", errors="replace"))
            if norm is not None and norm.strip():
                # collapse consecutive <LIT> (string fragments, escapes)
                if norm == "<LIT>" and tokens and tokens[-1].norm == "<LIT>" and tokens[-1].line_end >= node.start_point[0]:
                    tokens[-1] = Token("<LIT>", tokens[-1].line_start, node.end_point[0] + 1)
                else:
                    tokens.append(Token(norm, node.start_point[0] + 1, node.end_point[0] + 1))
            continue
        stack.extend(reversed(node.children))
    return tokens if tokens else None


# --- regex fallback tier (any language, lower fidelity) ---------------------
_RE_TOKEN = re.compile(
    r"""(?P<comment>//[^\n]*|\#[^\n]*|/\*.*?\*/)
      | (?P<string>"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')
      | (?P<number>\b\d[\w.]*\b)
      | (?P<ident>\b[A-Za-z_]\w*\b)
      | (?P<op>[{}()\[\];,.<>=+\-*/%&|^!~?:@]+)
    """,
    re.VERBOSE | re.DOTALL,
)

# keywords kept verbatim in the fallback so control flow survives masking
_COMMON_KEYWORDS = frozenset(
    """if else for while do switch case break continue return goto default
    try catch finally throw throws new delete class struct enum union interface
    extends implements import include package namespace using public private
    protected static final const void int long short float double char bool
    boolean string var let function def lambda yield async await in not and or
    is None True False null nullptr true false elif except with pass raise
    print main""".split()
)


# fallback-tier version of SKIP_SUBTREE_TYPES: blank import-ish lines while
# preserving line numbering (spans must still map correctly)
_RE_IMPORT_LINE = re.compile(
    r"^\s*(?:import\b|package\b|using\b|use\s+[\w:]+\s*;|#\s*include\b|from\s+[\w.]+\s+import\b)"
)


def _tokens_regex(text: str) -> list[Token]:
    lines = text.split("\n")
    text = "\n".join("" if _RE_IMPORT_LINE.match(ln) else ln for ln in lines)
    tokens: list[Token] = []
    for m in _RE_TOKEN.finditer(text):
        kind = m.lastgroup
        line_start = text.count("\n", 0, m.start()) + 1
        line_end = text.count("\n", 0, m.end()) + 1
        if kind == "comment":
            continue
        if kind in ("string", "number"):
            if tokens and tokens[-1].norm == "<LIT>" and tokens[-1].line_end == line_end:
                continue
            tokens.append(Token("<LIT>", line_start, line_end))
        elif kind == "ident":
            word = m.group()
            norm = word if word in _COMMON_KEYWORDS else "<ID>"
            tokens.append(Token(norm, line_start, line_end))
        else:
            tokens.append(Token(m.group(), line_start, line_end))
    return tokens


def normalize(text: str, lang: str) -> tuple[list[Token], str]:
    """-> (tokens, frontend_tier); tier is 'treesitter' or 'regex' (fallback)."""
    tokens = _tokens_treesitter(text, lang)
    if tokens is not None:
        return tokens, "treesitter"
    return _tokens_regex(text), "regex"
