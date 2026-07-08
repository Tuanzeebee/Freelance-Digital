"""Front-end normalization: rename/literal-invariance, comments, fallback tier."""
from src.frontend.normalize import normalize

JAVA_A = """
public class Foo {
    // sum of squares
    public static int calc(int limit) {
        int total = 0;
        for (int i = 0; i < limit; i++) { total += i * i; }
        return total;
    }
}
"""

# same program, renamed identifiers + changed literals + different comments
JAVA_B = """
public class Bar {
    /* something else entirely */
    public static int process(int bound) {
        int acc = 7;
        for (int k = 3; k < bound; k++) { acc += k * k; }
        return acc;
    }
}
"""

JAVA_DIFFERENT = """
public class Qux {
    public static void main(String[] args) {
        while (true) { System.out.println("hi"); }
    }
}
"""


def test_treesitter_tier_used_for_java():
    _, tier = normalize(JAVA_A, "java")
    assert tier == "treesitter"


def test_rename_and_literal_invariance():
    ta, _ = normalize(JAVA_A, "java")
    tb, _ = normalize(JAVA_B, "java")
    assert [t.norm for t in ta] == [t.norm for t in tb]


def test_different_program_differs():
    ta, _ = normalize(JAVA_A, "java")
    tc, _ = normalize(JAVA_DIFFERENT, "java")
    assert [t.norm for t in ta] != [t.norm for t in tc]


def test_comments_dropped_and_ids_masked():
    ta, _ = normalize(JAVA_A, "java")
    norms = [t.norm for t in ta]
    assert "<ID>" in norms and "<LIT>" in norms
    assert not any("sum of squares" in n for n in norms)
    assert "total" not in norms  # identifier masked


def test_line_numbers_are_1_indexed_and_ordered():
    ta, _ = normalize(JAVA_A, "java")
    assert ta[0].line_start >= 1
    assert all(t.line_end >= t.line_start for t in ta)
    assert all(b.line_start >= a.line_start for a, b in zip(ta, ta[1:]))


def test_regex_fallback_for_unknown_language():
    tokens, tier = normalize("fn main() void { var x: i32 = 42; }", "zig")
    assert tier == "regex"
    norms = [t.norm for t in tokens]
    assert "<LIT>" in norms and "<ID>" in norms


def test_fallback_never_crashes_on_garbage():
    tokens, tier = normalize("\x00\x01 ??? \\\\ unterminated \" ', 0xFF", "brainfuck")
    assert tier == "regex"
    assert isinstance(tokens, list)
