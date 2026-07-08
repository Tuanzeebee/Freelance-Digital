"""Ablation on SELF-GENERATED pairs — quarantined from main metrics (§0.1, §6.6).

Circular-evaluation guard: these transformed pairs exercise exactly the
invariances the normalizer was built to cancel, so high scores here prove
robustness of the front-end, NOT detection quality. They never enter
eval_tier1.json; results go to reports/ablation.json only.

Transforms (java, tree-sitter-driven):
  rename_identifiers — every identifier -> v0, v1, ...
  change_literals    — every number/string literal value replaced
  strip_comments     — comments removed
  inject_comments    — noise comment lines inserted between statements
"""
from __future__ import annotations

import json
import random
import sys
from datetime import datetime, timezone

from src import config
from src.core.score import score_pair
from src.core.winnow import winnow
from src.frontend.normalize import normalize
from src.frontend.registry import get_parser
from src.pipeline.ingest import load_jsonl

SAMPLE_SIZE = 50


def _leaves(text: str):
    parser = get_parser("java")
    tree = parser.parse(text.encode("utf-8", errors="replace"))
    out = []
    stack = [tree.root_node]
    while stack:
        node = stack.pop()
        if node.child_count == 0:
            out.append(node)
            continue
        stack.extend(reversed(node.children))
    return out


def _rebuild(text: str, edits: list[tuple[int, int, str]]) -> str:
    data = text.encode("utf-8", errors="replace")
    for start, end, repl in sorted(edits, reverse=True):
        data = data[:start] + repl.encode() + data[end:]
    return data.decode("utf-8", errors="replace")


def rename_identifiers(text: str) -> str:
    mapping: dict[str, str] = {}
    edits = []
    for node in _leaves(text):
        if node.type.endswith(("identifier", "_name")):
            name = node.text.decode("utf-8", errors="replace")
            if name not in mapping:
                mapping[name] = f"v{len(mapping)}"
            edits.append((node.start_byte, node.end_byte, mapping[name]))
    return _rebuild(text, edits)


def change_literals(text: str) -> str:
    edits = []
    for node in _leaves(text):
        if "string" in node.type and node.type != "string_fragment":
            continue  # keep quotes, replace fragments below
        if node.type == "string_fragment":
            edits.append((node.start_byte, node.end_byte, "x" * max(1, node.end_byte - node.start_byte)))
        elif "literal" in node.type and any(c.isdigit() for c in node.text.decode("utf-8", "replace")):
            edits.append((node.start_byte, node.end_byte, "7"))
    return _rebuild(text, edits)


def strip_comments(text: str) -> str:
    parser = get_parser("java")
    tree = parser.parse(text.encode("utf-8", errors="replace"))
    edits = []
    stack = [tree.root_node]
    while stack:
        node = stack.pop()
        if "comment" in node.type:
            edits.append((node.start_byte, node.end_byte, ""))
            continue
        stack.extend(reversed(node.children))
    return _rebuild(text, edits)


def inject_comments(text: str, rng: random.Random) -> str:
    lines = text.splitlines()
    out = []
    for line in lines:
        out.append(line)
        if line.strip().endswith((";", "{", "}")) and rng.random() < 0.4:
            out.append(f"    // noise {rng.randint(0, 999999)}")
    return "\n".join(out)


TRANSFORMS = ("rename_identifiers", "change_literals", "strip_comments", "inject_comments")


def main() -> int:
    rng = random.Random(config.RANDOM_SEED)
    train_ids = set()
    for p in load_jsonl(config.SPLITS_DIR / "train.jsonl"):
        train_ids.update((p["id_a"], p["id_b"]))
    files = [
        f
        for f in load_jsonl(config.INTERIM_DIR / "files.jsonl")
        if f["id"] in train_ids and f["lang"] == "java" and len(f["text"]) > 200
    ]
    files.sort(key=lambda f: f["id"])
    sample = rng.sample(files, min(SAMPLE_SIZE, len(files)))

    results = {name: [] for name in TRANSFORMS}
    for f in sample:
        text = f["text"]
        tokens, _ = normalize(text, "java")
        fps = winnow(tokens)
        for name in TRANSFORMS:
            if name == "inject_comments":
                mutated = inject_comments(text, rng)
            else:
                mutated = globals()[name](text)
            m_tokens, _ = normalize(mutated, "java")
            ps = score_pair(text, mutated, "java", tokens, m_tokens, fps, winnow(m_tokens))
            results[name].append(ps.score)

    report = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "seed": config.RANDOM_SEED,
        "sample_size": len(sample),
        "warning": (
            "SELF-GENERATED pairs — quarantined from main metrics (§0.1). High scores "
            "show front-end invariance to these transforms, not detection quality."
        ),
        "mean_score_after_transform": {
            name: round(sum(v) / len(v), 4) for name, v in results.items()
        },
        "min_score_after_transform": {name: round(min(v), 4) for name, v in results.items()},
    }
    config.REPORTS_DIR.mkdir(exist_ok=True)
    (config.REPORTS_DIR / "ablation.json").write_text(
        json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    print(json.dumps(report, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
