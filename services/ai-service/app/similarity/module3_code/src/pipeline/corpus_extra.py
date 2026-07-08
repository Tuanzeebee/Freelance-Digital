"""Corpus-only docs for extra detection languages (Ruby, C#, Rust, Go, JS...).

These files go INTO THE INDEX so uploads in those languages have something to
compare against — but they create NO labeled pairs and touch NO splits: the
Tier-1 evaluation (java/c/cpp/python) stays byte-identical. Per spec §7 the
extra languages are Tier-2: detection works end-to-end, metrics are only
verified indirectly.

Deterministic without RNG: problems in sorted order, per problem the first
CODENET_EXTRA_PER_PROBLEM Accepted submissions by sorted submission_id.
Output: data/interim/files_corpus_extra.jsonl (consumed by index_build).
"""
from __future__ import annotations

import csv
import json
import sys
import time
from collections import Counter

from src import config
from src.pipeline.ingest import file_record


def collect() -> list[dict]:
    root = config.DATASET_PATHS["codenet"]
    meta_dir = root / "metadata"
    data_dir = root / "data"
    taken: Counter[str] = Counter()
    records: list[dict] = []
    langs = config.CODENET_EXTRA_LANGUAGES

    for meta in sorted(meta_dir.glob("p*.csv")):
        if all(taken[l] >= config.CODENET_EXTRA_MAX_FILES for l in langs.values()):
            break
        problem = meta.stem
        try:
            with open(meta, newline="", encoding="utf-8", errors="replace") as fh:
                rows = [
                    r
                    for r in csv.DictReader(fh)
                    if r["status"] == "Accepted" and r["language"] in langs
                ]
        except OSError:
            continue
        rows.sort(key=lambda r: r["submission_id"])
        per_problem: Counter[str] = Counter()
        for row in rows:
            lang = langs[row["language"]]
            if (
                taken[lang] >= config.CODENET_EXTRA_MAX_FILES
                or per_problem[lang] >= config.CODENET_EXTRA_PER_PROBLEM
            ):
                continue
            path = data_dir / problem / row["language"] / f"{row['submission_id']}.{row['filename_ext']}"
            if not path.is_file() or path.stat().st_size > config.CODENET_MAX_FILE_BYTES:
                continue
            rec = file_record("codenet_extra", path, lang, problem_id=problem)
            if not rec["text"].strip():
                continue
            records.append(rec)
            taken[lang] += 1
            per_problem[lang] += 1
    return records


def main() -> int:
    t0 = time.time()
    records = collect()
    out = config.INTERIM_DIR / "files_corpus_extra.jsonl"
    with open(out, "w", encoding="utf-8") as fh:
        for rec in records:
            fh.write(json.dumps(rec, ensure_ascii=False) + "\n")
    by_lang = Counter(r["lang"] for r in records)
    print(f"[corpus_extra] {len(records)} files -> {out} ({time.time() - t0:.1f}s)")
    for lang, n in sorted(by_lang.items()):
        print(f"  {lang:<11} {n:>5}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
