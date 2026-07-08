"""False-positive reduction + near-duplicate ("clone có chỉnh sửa") cases."""
import pytest

from src import config
from src.frontend.normalize import normalize

IMPORT_BLOCK = """package com.example.app;

import java.util.List;
import java.util.Map;
import java.io.IOException;
import org.springframework.web.bind.annotation.RestController;
"""

BODY = """
public class Svc {
    private final int limit;
    Svc(int limit) { this.limit = limit; }
    int run(int n) { int acc = 0; for (int i = 0; i < n && i < limit; i++) { acc += i * 3; } return acc; }
}
"""

BOILERPLATE_POJO = """package com.example.dto;

import java.util.Objects;
import java.io.Serializable;

public class UserDto implements Serializable {
    private Long id;
    private String name;
    private String email;

    public UserDto() {}

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public String getName() { return name; }
    public void setName(String name) { this.name = name; }
    public String getEmail() { return email; }
    public void setEmail(String email) { this.email = email; }
}
"""


# ---------------------------------------------------- normalize-level rules --
def test_imports_and_package_do_not_contribute_tokens():
    with_imports, _ = normalize(IMPORT_BLOCK + BODY, "java")
    without, _ = normalize(BODY, "java")
    assert [t.norm for t in with_imports] == [t.norm for t in without]


def test_python_imports_stripped():
    a, _ = normalize("import os\nfrom sys import argv\nx = 1 + 2\n", "python")
    b, _ = normalize("x = 1 + 2\n", "python")
    assert [t.norm for t in a] == [t.norm for t in b]


def test_fallback_tier_strips_import_lines():
    a, tier = normalize("import os\nproc run() = echo 1 + 2", "nim")
    b, _ = normalize("proc run() = echo 1 + 2", "nim")
    assert tier == "regex"
    assert [t.norm for t in a] == [t.norm for t in b]


# ------------------------------------------------------------ level mapping --
def test_similarity_level_bands():
    t = 0.445
    assert config.similarity_level(0.10, t) == "safe"
    assert config.similarity_level(0.35, t) == "low"
    assert config.similarity_level(0.50, t) == "medium"
    assert config.similarity_level(0.70, t) == "high"
    assert config.similarity_level(0.85, t) == "very_high"
    # band edges are ordered regardless of threshold value
    for score in (0.0, 0.2, 0.4, 0.6, 0.8, 1.0):
        assert config.similarity_level(score, t) in (
            "safe", "low", "medium", "high", "very_high"
        )


# ----------------------------------------------------------- engine-level ----
needs_index = pytest.mark.skipif(
    not (config.INDEX_DIR / "lsh.pkl").is_file(),
    reason="index not built — run src.pipeline.index_build",
)


@pytest.fixture(scope="module")
def engine():
    from src.pipeline.query import QueryEngine

    return QueryEngine()


@needs_index
def test_boilerplate_pojo_not_flagged(engine):
    # pure imports + default ctor + getters/setters: must never be flagged as
    # copying evidence, whatever it happens to resemble in the corpus
    r = engine.check(BOILERPLATE_POJO, "java")
    assert r["is_suspect"] is False
    assert r["level"] in ("safe", "low", "medium")  # and never a flag


@needs_index
def test_check_response_carries_level(engine):
    r = engine.check(BODY, "java")
    assert r["level"] == config.similarity_level(r["score"], r["meta"]["decision_threshold"])


def _reorder_methods(text: str) -> str:
    """Swap the order of the first two method declarations (tree-sitter)."""
    from src.frontend.registry import get_parser

    tree = get_parser("java").parse(text.encode())
    methods = []
    stack = [tree.root_node]
    while stack:
        node = stack.pop()
        if node.type == "method_declaration":
            methods.append((node.start_byte, node.end_byte))
        stack.extend(reversed(node.children))
    methods.sort()
    if len(methods) < 2:
        return text
    (s1, e1), (s2, e2) = methods[0], methods[1]
    data = text.encode()
    swapped = data[:s1] + data[s2:e2] + data[e1:s2] + data[s1:e1] + data[e2:]
    return swapped.decode()


@needs_index
def test_near_duplicate_edited_clone_still_flagged(engine):
    # "clone có chỉnh sửa": rename ALL identifiers + reorder methods + change
    # literals — the realistic evasion combo. Must remain flagged.
    from src.pipeline.ablation import change_literals, rename_identifiers

    source = None
    for did, doc in engine.docs.items():
        p = config.ROOT / doc["path"]
        if doc["lang"] == "java" and 500 <= len(doc["tok"]) <= 2500 and p.is_file():
            text = p.read_text(encoding="utf-8", errors="replace")
            if text.count("static") >= 2:  # needs >=2 methods to reorder
                source = (did, text)
                break
    if source is None:
        pytest.skip("no suitable multi-method java file")
    did, text = source
    edited = rename_identifiers(_reorder_methods(change_literals(text)))
    assert edited != text
    r = engine.check(edited, "java", exclude_id=did)
    assert r["is_suspect"] is True, f"edited clone escaped (score={r['score']})"
    assert r["level"] in ("medium", "high", "very_high")
    assert r["meta"]["rare_shared"] >= config.MIN_RARE_SHARED


# ------------------------------------------------------- generated-code skip --
def test_generated_code_skipped_in_zip():
    from tests.test_zip_check import make_zip
    from src.pipeline.zip_scan import scan_zip

    files, stats = scan_zip(
        make_zip(
            {
                "gen/api.pb.go": b"package api // whatever",
                "gen/Model.java": b"// This file was automatically generated. DO NOT EDIT.\nclass Model { int x = 1; }",
                "src/Real.java": b"class Real { int y(int a) { return a * 7 + 1; } }",
            }
        )
    )
    assert [f.path for f in files] == ["src/Real.java"]
    assert stats["generated"] == 2
