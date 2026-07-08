"""Language registry: file extension -> language -> tree-sitter parser.

Grammar loading degrades gracefully (spec §12): if tree-sitter or a grammar is
unavailable the caller gets None and must fall back to the regex tokenizer —
lower tier, never a crash.
"""
from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from src import config

# languages we ship grammars for via tree-sitter-language-pack
# (csharp has no grammar in the pack -> falls back to regex tier gracefully)
TS_LANGUAGES = {
    "python", "java", "c", "cpp", "javascript", "go",
    "ruby", "rust", "haskell", "kotlin", "php", "d", "scala", "ocaml",
}


def lang_for_path(path: str | Path) -> str | None:
    return config.EXT_LANG.get(Path(path).suffix.lower())


@lru_cache(maxsize=None)
def get_parser(lang: str):
    """tree-sitter parser for `lang`, or None if unavailable (fallback tier)."""
    if lang not in TS_LANGUAGES:
        return None
    try:
        from tree_sitter_language_pack import get_parser as _get

        return _get(lang)
    except Exception:
        return None
