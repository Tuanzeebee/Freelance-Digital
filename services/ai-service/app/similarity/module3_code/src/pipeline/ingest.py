"""Ingest Tier-1 plagiarism datasets into the common schema (spec §4).

Outputs (data/interim/):
  files.jsonl : {id, lang, path, text, problem_id?, dataset}
  pairs.jsonl : {id_a, id_b, label, group, plag_level?, dataset}

Group mapping (spec §6):
  obfuscated    — labeled plagiarism, mostly lexical edits (positive, easy)
  reimplemented — labeled plagiarism with structural rewrites (positive, hard)
  coincidental  — same problem, independent authors (hard negative)
  unrelated     — different problems/tasks (easy negative)

All sampling is driven by random.Random(RANDOM_SEED) over sorted inputs, so
two runs produce byte-identical output (Acceptance A).
"""
from __future__ import annotations

import csv
import hashlib
import json
import random
import sys
from collections import Counter
from pathlib import Path

from src import config


def make_id(dataset: str, relpath: str) -> str:
    """Stable 64-bit id from dataset + path (blake2b, never builtin hash())."""
    return hashlib.blake2b(f"{dataset}:{relpath}".encode(), digest_size=8).hexdigest()


def read_text(path: Path) -> str:
    return path.read_text(encoding="utf-8", errors="replace")


def file_record(dataset: str, path: Path, lang: str, problem_id: str | None = None) -> dict:
    rel = str(path.relative_to(config.ROOT)).replace("\\", "/")
    return {
        "id": make_id(dataset, rel),
        "lang": lang,
        "path": rel,
        "text": read_text(path),
        "problem_id": problem_id,
        "dataset": dataset,
    }


def pair_record(
    id_a: str, id_b: str, label: int, group: str, dataset: str, plag_level: str | None = None
) -> dict:
    return {
        "id_a": id_a,
        "id_b": id_b,
        "label": label,
        "group": group,
        "plag_level": plag_level,
        "dataset": dataset,
    }


# ---------------------------------------------------------------------------
# IR-Plag (Java): case-XX/{original, plagiarized/L1..L6/NN/, non-plagiarized/NN/}
# L1–L4 = lexical obfuscation, L5–L6 = structural rewrite (reimplemented).
# non-plagiarized = independent solutions to the same task -> coincidental.
# ---------------------------------------------------------------------------
def ingest_irplag(rng: random.Random) -> tuple[list[dict], list[dict]]:
    root = config.DATASET_PATHS["irplag"]
    files: list[dict] = []
    pairs: list[dict] = []
    case_members: dict[str, list[str]] = {}  # case -> all file ids (for unrelated)

    for case_dir in sorted(root.glob("case-*")):
        case = case_dir.name
        originals = sorted((case_dir / "original").glob("*.java"))
        if not originals:
            continue
        orig_rec = file_record("irplag", originals[0], "java", problem_id=case)
        files.append(orig_rec)
        members = [orig_rec["id"]]

        for level_dir in sorted((case_dir / "plagiarized").glob("L*")):
            level = level_dir.name  # L1..L6
            group = "obfuscated" if level in ("L1", "L2", "L3", "L4") else "reimplemented"
            for sub in sorted(level_dir.iterdir()):
                if not sub.is_dir():
                    continue
                for java in sorted(sub.glob("*.java")):
                    rec = file_record("irplag", java, "java", problem_id=case)
                    files.append(rec)
                    members.append(rec["id"])
                    pairs.append(
                        pair_record(orig_rec["id"], rec["id"], 1, group, "irplag", plag_level=level)
                    )

        for sub in sorted((case_dir / "non-plagiarized").iterdir()):
            if not sub.is_dir():
                continue
            for java in sorted(sub.glob("*.java")):
                rec = file_record("irplag", java, "java", problem_id=case)
                files.append(rec)
                members.append(rec["id"])
                # same task, independently written -> hard negative, NOT violation
                pairs.append(pair_record(orig_rec["id"], rec["id"], 0, "coincidental", "irplag"))

        case_members[case] = members

    # unrelated: pairs across different cases, sampled 1:1 with positives
    n_pos = sum(1 for p in pairs if p["label"] == 1)
    cases = sorted(case_members)
    seen: set[tuple[str, str]] = set()
    attempts = 0
    while len(seen) < n_pos and attempts < n_pos * 20:
        attempts += 1
        ca, cb = rng.sample(cases, 2)
        a = rng.choice(case_members[ca])
        b = rng.choice(case_members[cb])
        key = (min(a, b), max(a, b))
        if key in seen:
            continue
        seen.add(key)
        pairs.append(pair_record(key[0], key[1], 0, "unrelated", "irplag"))
    return files, pairs


# ---------------------------------------------------------------------------
# ConPlag (Java): versions/labels.csv (sub1,sub2,problem,verdict),
# files at versions/version_2/<sub1>_<sub2>/<sub>.java (template-removed).
# verdict=1 -> confirmed contest plagiarism; verdict=0 -> same problem,
# judged NOT plagiarism => real-world coincidental hard negative.
# ---------------------------------------------------------------------------
def ingest_conplag(rng: random.Random) -> tuple[list[dict], list[dict]]:
    root = config.DATASET_PATHS["conplag"]
    files: list[dict] = []
    pairs: list[dict] = []
    by_sub: dict[str, dict] = {}  # submission id -> file record (dedupe across pair dirs)

    with open(root / "labels.csv", newline="", encoding="utf-8") as fh:
        rows = list(csv.DictReader(fh))

    for row in rows:
        sub1, sub2 = row["sub1"], row["sub2"]
        problem, verdict = row["problem"], int(row["verdict"])
        pair_dir = root / "version_2" / f"{sub1}_{sub2}"
        if not pair_dir.is_dir():
            continue
        recs = []
        for sub in (sub1, sub2):
            if sub not in by_sub:
                src = pair_dir / f"{sub}.java"
                if not src.is_file():
                    break
                by_sub[sub] = file_record("conplag", src, "java", problem_id=problem)
                files.append(by_sub[sub])
            recs.append(by_sub[sub])
        if len(recs) != 2:
            continue
        group = "obfuscated" if verdict == 1 else "coincidental"
        pairs.append(pair_record(recs[0]["id"], recs[1]["id"], verdict, group, "conplag"))
    return files, pairs


# ---------------------------------------------------------------------------
# SOCO PAN@FIRE 2014 (Java + C).
# train: flat java/, c/ + SOCO14-<lang>.qrel ("003.java 004.java" = reuse pair)
# test:  <lang>/{A1,A2,B1,B2,C1,C2}/<name> + soco14-test-<lang>-update.qrel
# qrel pairs -> positive (obfuscated); sampled non-qrel pairs -> unrelated.
# ---------------------------------------------------------------------------
def _soco_split(part: str, lang_dir: str, lang: str, qrel: Path, rng: random.Random,
                files: list[dict], pairs: list[dict]) -> None:
    root = config.DATASET_PATHS[part]
    dataset = part  # soco_train / soco_test

    # collect available files (test set is nested one level)
    base = root / lang_dir
    candidates = sorted(p for p in base.rglob("*") if p.is_file())
    by_name: dict[str, Path] = {p.name: p for p in candidates}

    qrel_pairs: list[tuple[str, str]] = []
    for line in qrel.read_text(encoding="utf-8", errors="replace").splitlines():
        parts = line.split()
        if len(parts) == 2:
            qrel_pairs.append((parts[0], parts[1]))

    ingested: dict[str, str] = {}  # filename -> id

    def add_file(name: str) -> str | None:
        if name in ingested:
            return ingested[name]
        path = by_name.get(name)
        if path is None:
            return None
        rec = file_record(dataset, path, lang)
        files.append(rec)
        ingested[name] = rec["id"]
        return rec["id"]

    n_pos = 0
    dropped = 0
    for a, b in qrel_pairs:
        ia, ib = add_file(a), add_file(b)
        if ia and ib:
            pairs.append(pair_record(ia, ib, 1, "obfuscated", dataset))
            n_pos += 1
        else:
            dropped += 1  # qrel references a file absent from this language dir (dataset defect)
    if dropped:
        print(f"[ingest] {dataset}/{lang}: dropped {dropped}/{len(qrel_pairs)} qrel pairs (file missing in {lang_dir}/)")

    # unrelated negatives, 1:1 with positives, from the same collection
    names = sorted(by_name)
    qrel_set = {tuple(sorted(p)) for p in qrel_pairs}
    seen: set[tuple[str, str]] = set()
    attempts = 0
    target = int(n_pos * config.SOCO_TEST_UNRELATED_RATIO)
    while len(seen) < target and attempts < target * 50:
        attempts += 1
        a, b = rng.sample(names, 2)
        key = tuple(sorted((a, b)))
        if key in qrel_set or key in seen:
            continue
        seen.add(key)
        ia, ib = add_file(key[0]), add_file(key[1])
        if ia and ib:
            pairs.append(pair_record(ia, ib, 0, "unrelated", dataset))


def ingest_soco(rng: random.Random) -> tuple[list[dict], list[dict]]:
    files: list[dict] = []
    pairs: list[dict] = []
    train = config.DATASET_PATHS["soco_train"]
    test = config.DATASET_PATHS["soco_test"]
    _soco_split("soco_train", "java", "java", train / "SOCO14-java.qrel", rng, files, pairs)
    _soco_split("soco_train", "c", "c", train / "SOCO14-c.qrel", rng, files, pairs)
    _soco_split("soco_test", "java", "java", test / "soco14-test-java-update.qrel", rng, files, pairs)
    _soco_split("soco_test", "c", "c", test / "soco14-test-c-update.qrel", rng, files, pairs)
    return files, pairs


# ---------------------------------------------------------------------------
# Orchestration
# ---------------------------------------------------------------------------
def write_jsonl(path: Path, rows: list[dict]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="\n") as fh:
        for row in rows:
            fh.write(json.dumps(row, ensure_ascii=False, sort_keys=True) + "\n")


def load_jsonl(path: Path) -> list[dict]:
    if not path.is_file():
        return []
    with open(path, encoding="utf-8") as fh:
        return [json.loads(line) for line in fh if line.strip()]


def print_stats(files: list[dict], pairs: list[dict]) -> None:
    lang_of = {f["id"]: f["lang"] for f in files}
    print(f"\nfiles: {len(files)}   pairs: {len(pairs)}")
    print(f"{'dataset':<12}{'group':<15}{'lang':<8}{'label':<7}{'n':>6}")
    print("-" * 48)
    counter = Counter(
        (p["dataset"], p["group"], lang_of.get(p["id_a"], "?"), p["label"]) for p in pairs
    )
    for (ds, group, lang, label), n in sorted(counter.items()):
        print(f"{ds:<12}{group:<15}{lang:<8}{label:<7}{n:>6}")
    print("-" * 48)
    by_group = Counter(p["group"] for p in pairs)
    for group in ("obfuscated", "reimplemented", "coincidental", "unrelated"):
        print(f"  {group:<15}{by_group.get(group, 0):>6}")
    if by_group.get("coincidental", 0) == 0:
        print("!! ACCEPTANCE A FAIL: no coincidental pairs — STOP (spec §4/§11)")


def main() -> int:
    rng = random.Random(config.RANDOM_SEED)
    all_files: list[dict] = []
    all_pairs: list[dict] = []
    for name, fn in (("irplag", ingest_irplag), ("conplag", ingest_conplag), ("soco", ingest_soco)):
        files, pairs = fn(rng)
        print(f"[ingest] {name}: {len(files)} files, {len(pairs)} pairs")
        all_files.extend(files)
        all_pairs.extend(pairs)

    # dedupe file records by id (a file may be referenced by several pairs)
    seen_ids: set[str] = set()
    uniq_files = []
    for f in all_files:
        if f["id"] not in seen_ids:
            seen_ids.add(f["id"])
            uniq_files.append(f)

    write_jsonl(config.INTERIM_DIR / "files.jsonl", uniq_files)
    write_jsonl(config.INTERIM_DIR / "pairs.jsonl", all_pairs)

    # combined stats include CodeNet output when build_negatives already ran
    cn_files = load_jsonl(config.INTERIM_DIR / "files_codenet.jsonl")
    cn_pairs = load_jsonl(config.INTERIM_DIR / "pairs_codenet.jsonl")
    if cn_pairs:
        print(f"[ingest] + codenet interim found: {len(cn_files)} files, {len(cn_pairs)} pairs")
    print_stats(uniq_files + cn_files, all_pairs + cn_pairs)
    return 0


if __name__ == "__main__":
    sys.exit(main())
