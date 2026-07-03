"""Build the BM25 index offline and persist it for the matching service.

Usage (from services/ai-service/):

    python scripts/build_index.py                                   # data/freelancers.csv
    python scripts/build_index.py --source app/matching/data/merged_clean.csv --limit 20000
    python scripts/build_index.py --out models/bm25_index.pkl

The service loads the pickle at startup (router.py, BM25_INDEX_PATH env — default
models/bm25_index.pkl). Column mapping is flexible: a real freelancers.csv
(id,title,skills,bio,...) and merged_clean.csv (job_id,title,skills,description,...)
both work.
"""

from __future__ import annotations

import argparse
import csv
import itertools
import json
import logging
import sys
import time
from pathlib import Path

_SERVICE_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(_SERVICE_ROOT))

from app.matching.services.bm25_index import FreelancerBM25Index  # noqa: E402

_DEFAULT_SOURCE = _SERVICE_ROOT / "app" / "matching" / "data" / "freelancers.csv"
_DEFAULT_OUT = _SERVICE_ROOT / "models" / "bm25_index.pkl"

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("build_index")


def _parse_skills(raw: str) -> list[str]:
    """Accept a JSON list ('["python", "react"]') or a comma-separated string."""
    if not raw:
        return []
    try:
        value = json.loads(raw)
        if isinstance(value, list):
            return [str(s) for s in value]
    except (json.JSONDecodeError, TypeError):
        pass
    return [s.strip() for s in raw.split(",") if s.strip()]


def _row_to_profile(row: dict) -> dict | None:
    """Normalize one CSV row into the profile dict the index expects."""
    profile_id = row.get("id") or row.get("job_id") or row.get("freelancer_id")
    title = (row.get("title") or "").strip()
    if not profile_id or not title:
        return None
    return {
        "id": profile_id,
        "title": title,
        "skills": _parse_skills(row.get("skills", "")),
        "bio": row.get("bio") or row.get("description") or "",
        "specializations": row.get("specializations", ""),
        "rating": row.get("rating", ""),
        "completion_rate": row.get("completion_rate", ""),
    }


def load_profiles(source: Path, limit: int | None) -> list[dict]:
    profiles = []
    skipped = 0
    with source.open(encoding="utf-8", newline="") as f:
        reader = csv.DictReader(f)
        for row in itertools.islice(reader, limit):
            profile = _row_to_profile(row)
            if profile is None:
                skipped += 1
                continue
            profiles.append(profile)
    if skipped:
        log.warning("skipped %d rows without id/title", skipped)
    return profiles


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=_DEFAULT_SOURCE)
    parser.add_argument("--out", type=Path, default=_DEFAULT_OUT)
    parser.add_argument("--limit", type=int, default=None, help="max rows to index (default: all)")
    args = parser.parse_args()

    if not args.source.exists():
        data_dir = _DEFAULT_SOURCE.parent
        available = sorted(p.name for p in data_dir.glob("*.csv"))
        log.error("source not found: %s", args.source)
        log.error("available CSVs in %s: %s", data_dir, available or "(none)")
        log.error("hint: --source app/matching/data/merged_clean.csv")
        return 1

    t0 = time.perf_counter()
    profiles = load_profiles(args.source, args.limit)
    t_load = time.perf_counter() - t0
    log.info("loaded %d profiles from %s in %.2fs", len(profiles), args.source.name, t_load)
    if not profiles:
        log.error("no usable profiles — nothing to index")
        return 1

    t0 = time.perf_counter()
    index = FreelancerBM25Index()
    index.build_index(profiles)
    t_build = time.perf_counter() - t0
    log.info("built BM25 index over %d profiles in %.2fs", len(index), t_build)

    args.out.parent.mkdir(parents=True, exist_ok=True)
    t0 = time.perf_counter()
    index.save(args.out)
    t_save = time.perf_counter() - t0
    size_mb = args.out.stat().st_size / 1024 / 1024
    log.info("saved %s (%.1f MB) in %.2fs", args.out, size_mb, t_save)

    # smoke check: reload and run one query
    reloaded = FreelancerBM25Index.load(args.out)
    hits = reloaded.search("python developer api", top_k=3)
    log.info("smoke search 'python developer api' -> %d hits, top: %r",
             len(hits), hits[0]["title"][:60] if hits else None)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
