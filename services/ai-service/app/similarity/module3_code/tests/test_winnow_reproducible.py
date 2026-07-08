"""Winnowing must be deterministic ACROSS PROCESSES (spec §0: no builtin hash())."""
import subprocess
import sys
from pathlib import Path

from src import config
from src.core.winnow import fingerprint_set, winnow
from src.frontend.normalize import normalize

ROOT = Path(__file__).resolve().parent.parent

SNIPPET = """
public class Demo {
    public static int fib(int n) {
        if (n < 2) return n;
        int a = 0, b = 1;
        for (int i = 2; i <= n; i++) { int t = a + b; a = b; b = t; }
        return b;
    }
}
"""

_CHILD = """
import sys
sys.path.insert(0, r"{root}")
from src.core.winnow import winnow
from src.frontend.normalize import normalize
tokens, _ = normalize({snippet!r}, "java")
fps = winnow(tokens)
print(",".join(str(fp.hash) for fp in fps))
"""


def run_child() -> str:
    code = _CHILD.format(root=str(ROOT), snippet=SNIPPET)
    out = subprocess.run(
        [sys.executable, "-c", code], capture_output=True, text=True, check=True
    )
    return out.stdout.strip()


def test_fingerprints_identical_across_two_processes():
    assert run_child() == run_child() != ""


def test_fingerprints_match_in_process_value():
    tokens, _ = normalize(SNIPPET, "java")
    local = ",".join(str(fp.hash) for fp in winnow(tokens))
    assert local == run_child()


def test_guaranteed_match_bound():
    # identical inputs share all fingerprints; k+w-1 bound sanity
    tokens, _ = normalize(SNIPPET, "java")
    assert len(tokens) >= config.WINNOW_K + config.WINNOW_W - 1
    a = fingerprint_set(winnow(tokens))
    b = fingerprint_set(winnow(tokens))
    assert a and a == b


def test_spans_are_valid_lines():
    tokens, _ = normalize(SNIPPET, "java")
    for fp in winnow(tokens):
        assert 1 <= fp.line_start <= fp.line_end


def test_short_input_does_not_crash():
    tokens, _ = normalize("int x;", "java")
    assert winnow(tokens)  # degenerate single fingerprint
    assert winnow([]) == []
