"""Build the `coincidental` hard-negative group from IBM CodeNet (spec §11).

Recipe:
  1. Group submissions by problem_id (metadata/pXXXXX.csv).
  2. Keep Accepted submissions only, languages in config.CODENET_LANGUAGES,
     compare within the same language, different user_id.
  3. Sample pairs -> label=0, group=coincidental.
  4. Cap pairs per problem (CODENET_PAIRS_PER_PROBLEM) so no problem dominates.
  5. Drop near-exact duplicates (blake2b over whitespace-stripped text) — those
     may be true copies, not independent solutions.
  6. NEVER label this group as violation — same problem != plagiarism.

Also samples cross-problem `unrelated` easy negatives (same language).

Deterministic: sorted problem order + random.Random(RANDOM_SEED).
Outputs: data/interim/files_codenet.jsonl, data/interim/pairs_codenet.jsonl.
"""
from __future__ import annotations

import csv
import hashlib
import random
import sys
from collections import defaultdict
from pathlib import Path

from src import config
from src.pipeline.ingest import file_record, pair_record, write_jsonl


def content_key(text: str) -> str:
    """Fingerprint for exact-duplicate filtering (whitespace-insensitive)."""
    stripped = "".join(text.split())
    return hashlib.blake2b(stripped.encode(), digest_size=8).hexdigest()


def eligible_submissions(problem_id: str, codenet: Path) -> dict[str, list[dict]]:
    """Accepted submissions of supported languages, keyed by our lang code."""
    meta = codenet / "metadata" / f"{problem_id}.csv"
    data_dir = codenet / "data" / problem_id
    if not meta.is_file() or not data_dir.is_dir():
        return {}
    out: dict[str, list[dict]] = defaultdict(list)
    with open(meta, newline="", encoding="utf-8", errors="replace") as fh:
        for row in csv.DictReader(fh):
            lang = config.CODENET_LANGUAGES.get(row["language"])
            if lang is None or row["status"] != "Accepted":
                continue
            path = data_dir / row["language"] / f"{row['submission_id']}.{row['filename_ext']}"
            out[lang].append({"user": row["user_id"], "path": path})
    return out


def build(rng: random.Random) -> tuple[list[dict], list[dict]]:
    codenet = config.DATASET_PATHS["codenet"]
    problems = sorted(p.stem for p in (codenet / "metadata").glob("p*.csv"))

    files: dict[str, dict] = {}  # id -> record (only files actually used)
    pairs: list[dict] = []
    # (lang, problem) -> file ids, kept for cross-problem unrelated sampling
    pool: dict[tuple[str, str], list[str]] = defaultdict(list)

    def load_file(problem: str, lang: str, path: Path) -> dict | None:
        try:
            if not path.is_file() or path.stat().st_size > config.CODENET_MAX_FILE_BYTES:
                return None
        except OSError:
            return None
        rec = file_record("codenet", path, lang, problem_id=problem)
        return rec

    used_problems = 0
    for problem in problems:
        if used_problems >= config.CODENET_MAX_PROBLEMS:
            break
        by_lang = eligible_submissions(problem, codenet)
        problem_pairs = 0
        active_langs = [l for l in sorted(by_lang) if len(by_lang[l]) >= 2]
        if not active_langs:
            continue
        # split the per-problem cap across languages so one language (e.g. C)
        # cannot consume the whole quota
        lang_quota = max(1, config.CODENET_PAIRS_PER_PROBLEM // len(active_langs))
        for lang in active_langs:
            subs = by_lang[lang]
            lang_pairs = 0
            if problem_pairs >= config.CODENET_PAIRS_PER_PROBLEM:
                break
            # candidate index pairs with different authors, deterministic order
            idx_pairs = [
                (i, j)
                for i in range(len(subs))
                for j in range(i + 1, len(subs))
                if subs[i]["user"] != subs[j]["user"]
            ]
            rng.shuffle(idx_pairs)
            loaded: dict[int, dict | None] = {}
            for i, j in idx_pairs:
                if lang_pairs >= lang_quota or problem_pairs >= config.CODENET_PAIRS_PER_PROBLEM:
                    break
                for k in (i, j):
                    if k not in loaded:
                        loaded[k] = load_file(problem, lang, subs[k]["path"])
                ra, rb = loaded[i], loaded[j]
                if ra is None or rb is None:
                    continue
                if content_key(ra["text"]) == content_key(rb["text"]):
                    continue  # likely a true copy, not an independent solution (§11.5)
                for rec in (ra, rb):
                    if rec["id"] not in files:
                        files[rec["id"]] = rec
                        pool[(rec["lang"], problem)].append(rec["id"])
                pairs.append(pair_record(ra["id"], rb["id"], 0, "coincidental", "codenet"))
                problem_pairs += 1
                lang_pairs += 1
        if problem_pairs:
            used_problems += 1

    # cross-problem unrelated negatives (same language, different problems)
    by_lang_groups: dict[str, list[tuple[str, list[str]]]] = defaultdict(list)
    for (lang, problem), ids in sorted(pool.items()):
        by_lang_groups[lang].append((problem, ids))
    seen: set[tuple[str, str]] = set()
    attempts = 0
    while len(seen) < config.CODENET_UNRELATED_PAIRS and attempts < config.CODENET_UNRELATED_PAIRS * 30:
        attempts += 1
        langs = [l for l, groups in by_lang_groups.items() if len(groups) >= 2]
        if not langs:
            break
        lang = rng.choice(sorted(langs))
        (pa, ids_a), (pb, ids_b) = rng.sample(by_lang_groups[lang], 2)
        key = tuple(sorted((rng.choice(ids_a), rng.choice(ids_b))))
        if key in seen:
            continue
        seen.add(key)
        pairs.append(pair_record(key[0], key[1], 0, "unrelated", "codenet"))

    return list(files.values()), pairs


def main() -> int:
    rng = random.Random(config.RANDOM_SEED)
    files, pairs = build(rng)
    n_coin = sum(1 for p in pairs if p["group"] == "coincidental")
    n_unrel = len(pairs) - n_coin
    langs = sorted({f["lang"] for f in files})
    print(f"[build_negatives] {len(files)} files | coincidental={n_coin} unrelated={n_unrel} | langs={langs}")
    write_jsonl(config.INTERIM_DIR / "files_codenet.jsonl", files)
    write_jsonl(config.INTERIM_DIR / "pairs_codenet.jsonl", pairs)
    return 0


if __name__ == "__main__":
    sys.exit(main())
