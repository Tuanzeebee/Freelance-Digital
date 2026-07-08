"""matched_spans must point at the actual copied region (spec §10 test)."""
from src.core.spans import matched_spans, stage2_spans
from src.core.token_sim import token_similarity
from src.core.winnow import winnow
from src.frontend.normalize import normalize

# File A: helper block (lines 2-9 = gcd + lcm) later copied into file B.
FILE_A = """public class MathUtilA {
    static int gcd(int a, int b) {
        while (b != 0) {
            int t = b;
            b = a % b;
            a = t;
        }
        return a;
    }
}
"""

# File B: unrelated preamble (lines 1-8), copied block lands on lines 9-16.
FILE_B = """public class Other {
    public static void main(String[] args) {
        String greeting = "hello";
        StringBuilder sb = new StringBuilder();
        sb.append(greeting).append(42);
        System.out.println(sb.toString());
    }

    static int gcd(int a, int b) {
        while (b != 0) {
            int t = b;
            b = a % b;
            a = t;
        }
        return a;
    }
}
"""

COPY_A = (2, 9)  # gcd body in FILE_A
COPY_B = (9, 16)  # gcd body in FILE_B


def _spans():
    ta, _ = normalize(FILE_A, "java")
    tb, _ = normalize(FILE_B, "java")
    _, blocks = token_similarity(ta, tb)
    return matched_spans(blocks, ta, tb, winnow(ta), winnow(tb))


def test_span_covers_copied_region_on_both_sides():
    spans = _spans()
    assert spans, "no spans returned for a pair with a literal copied block"
    best = max(spans, key=lambda s: s["a"][1] - s["a"][0])
    # side A: overlapping the gcd block, not drifting to another file region
    assert best["a"][0] <= COPY_A[0] + 1 and best["a"][1] >= COPY_A[1] - 1
    # side B: must land on lines 9-16, NOT on the unrelated preamble
    assert best["b"][0] >= COPY_B[0] - 1, f"span leaked into preamble: {best}"
    assert best["b"][1] <= COPY_B[1] + 1


def test_spans_are_ordered_valid_line_ranges():
    for s in _spans():
        assert s["a"][0] <= s["a"][1] and s["b"][0] <= s["b"][1]
        assert s["a"][0] >= 1 and s["b"][0] >= 1


def test_identical_files_span_whole_file():
    ta, _ = normalize(FILE_A, "java")
    _, blocks = token_similarity(ta, ta)
    spans = stage2_spans(blocks, ta, ta)
    assert len(spans) == 1
    assert spans[0]["a"] == spans[0]["b"]
    assert spans[0]["a"][0] == 1 and spans[0]["a"][1] >= 9


def test_no_spans_for_unrelated_code():
    code_x = "public class A { static void x() { int i = 0; i++; } }"
    code_y = 'import java.util.List; interface Z { List<String> names(); }'
    tx, _ = normalize(code_x, "java")
    ty, _ = normalize(code_y, "java")
    _, blocks = token_similarity(tx, ty)
    assert stage2_spans(blocks, tx, ty) == []
