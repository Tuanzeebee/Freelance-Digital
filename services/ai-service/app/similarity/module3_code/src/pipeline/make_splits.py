"""Pair-level train/val/test split with no file leakage (spec Phase A.5, §6, §9).

Guarantee: a file never appears in two splits. Files are grouped into "units"
(union-find over problem_id groups + every positive/coincidental pair); each
unit is assigned to exactly one split. A pair survives only if both endpoints
landed in the same split — only cross-unit `unrelated` pairs can be dropped,
and the drop count is reported.

Deterministic: units processed in sorted order, random.Random(RANDOM_SEED).
Outputs: data/splits/{train,val,test}.jsonl (pair records + split field).
"""
from __future__ import annotations

import random
import sys
from collections import Counter, defaultdict

from src import config
from src.pipeline.ingest import load_jsonl, write_jsonl


class UnionFind:
    def __init__(self) -> None:
        self.parent: dict[str, str] = {}

    def find(self, x: str) -> str:
        self.parent.setdefault(x, x)
        while self.parent[x] != x:
            self.parent[x] = self.parent[self.parent[x]]
            x = self.parent[x]
        return x

    def union(self, a: str, b: str) -> None:
        ra, rb = self.find(a), self.find(b)
        if ra != rb:
            # deterministic root choice
            lo, hi = (ra, rb) if ra < rb else (rb, ra)
            self.parent[hi] = lo


def load_all() -> tuple[list[dict], list[dict]]:
    files = load_jsonl(config.INTERIM_DIR / "files.jsonl") + load_jsonl(
        config.INTERIM_DIR / "files_codenet.jsonl"
    )
    pairs = load_jsonl(config.INTERIM_DIR / "pairs.jsonl") + load_jsonl(
        config.INTERIM_DIR / "pairs_codenet.jsonl"
    )
    return files, pairs


def build_units(files: list[dict], pairs: list[dict]) -> dict[str, str]:
    """file id -> unit root. Units glue same-problem files and labeled pairs."""
    uf = UnionFind()
    for f in files:
        uf.find(f["id"])
        if f.get("problem_id"):
            uf.union(f["id"], f"unit::{f['dataset']}::{f['problem_id']}")
    for p in pairs:
        # unrelated pairs are deliberately NOT unioned: they are random
        # cross-unit edges and would collapse everything into one component
        if p["group"] != "unrelated":
            uf.union(p["id_a"], p["id_b"])
    return {f["id"]: uf.find(f["id"]) for f in files}


def assign_splits(pairs: list[dict], unit_of: dict[str, str], rng: random.Random) -> dict[str, str]:
    """Greedy balanced assignment of units to splits by pair volume."""
    unit_pairs: dict[str, int] = defaultdict(int)
    for p in pairs:
        ua, ub = unit_of[p["id_a"]], unit_of[p["id_b"]]
        if ua == ub:
            unit_pairs[ua] += 1
        else:  # cross-unit (unrelated) — half credit to each side
            unit_pairs[ua] += 1
            unit_pairs[ub] += 1

    units = sorted(unit_pairs)
    rng.shuffle(units)
    # large units first so greedy balancing works; shuffle breaks ties randomly
    units.sort(key=lambda u: -unit_pairs[u])

    total = sum(unit_pairs.values())
    targets = {s: frac * total for s, frac in config.SPLIT_FRACTIONS.items()}
    filled: dict[str, float] = {s: 0.0 for s in targets}
    unit_split: dict[str, str] = {}
    for u in units:
        # split with the largest remaining relative deficit
        s = min(filled, key=lambda s: (filled[s] / targets[s], s))
        unit_split[u] = s
        filled[s] += unit_pairs[u]
    return unit_split


def main() -> int:
    rng = random.Random(config.RANDOM_SEED)
    files, pairs = load_all()
    if not pairs:
        print("[make_splits] no pairs in data/interim — run ingest + build_negatives first")
        return 1
    unit_of = build_units(files, pairs)
    unit_split = assign_splits(pairs, unit_of, rng)

    out: dict[str, list[dict]] = {s: [] for s in config.SPLIT_FRACTIONS}
    dropped = Counter()
    for p in pairs:
        sa = unit_split[unit_of[p["id_a"]]]
        sb = unit_split[unit_of[p["id_b"]]]
        if sa == sb:
            out[sa].append({**p, "split": sa})
        else:
            dropped[p["group"]] += 1

    for split, rows in out.items():
        rows.sort(key=lambda p: (p["dataset"], p["id_a"], p["id_b"]))
        write_jsonl(config.SPLITS_DIR / f"{split}.jsonl", rows)

    print(f"[make_splits] dropped cross-split pairs: {dict(dropped)} (unrelated-only expected)")
    print(f"{'split':<8}{'total':>7}  groups")
    for split, rows in out.items():
        by_group = Counter(r["group"] for r in rows)
        print(f"{split:<8}{len(rows):>7}  {dict(sorted(by_group.items()))}")
    if any(g != "unrelated" for g in dropped):
        print("!! WARNING: non-unrelated pairs dropped — unit construction is broken")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
