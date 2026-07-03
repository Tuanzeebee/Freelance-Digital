"""Scientific benchmark: BM25 core vs SBERT-ANN fallback vs Hybrid — real data.

Produces the accuracy/latency numbers for the research report (IEEE-style):

  * IR metrics: NDCG@10, MRR, P@1, P@3, P@5 — mean ± 95% CI per system
  * Wilcoxon signed-rank test (BM25 vs each competitor) on per-query NDCG@10
  * Query latency on the eval corpus: P50/P95/P99 (SBERT split encode/search)
  * Scale test: HNSW ANN at 1M vectors (synthetic from real embedding
    distribution) — latency percentiles + Recall@10 vs exact search

Methodology mirrors the original Notion benchmark (AI_MATCHING_MODULE.md muc 1):
qrels graded by skill Jaccard (>=0.5 -> grade 2, >=0.25 -> grade 1). CAVEAT for
the report: this relevance definition under-credits SBERT's semantic advantage
(muc 1 "Giới hạn cần biết") and the production re-ranker itself uses skill
overlap, so we evaluate the RETRIEVAL layer only — evaluating the re-ranker
against skill-overlap qrels would be circular.

Usage (from services/ai-service/):
    python -m app.matching.evaluation.benchmark
    python -m app.matching.evaluation.benchmark --corpus-size 5000 --skip-scale
"""

from __future__ import annotations

import argparse
import csv
import itertools
import json
import logging
import os
import platform
import time
from pathlib import Path

import numpy as np

from app.matching.evaluation.evaluate import (
    ndcg_at_k,
    precision_at_k,
    reciprocal_rank,
)
from app.matching.services.bm25_index import FreelancerBM25Index
from app.matching.services.sbert_fallback import SBERTFallbackIndex

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("benchmark")

_DATA = Path(__file__).resolve().parent.parent / "data" / "merged_clean.csv"
_RESULTS_DIR = Path(__file__).resolve().parent / "results"

GRADE2_JACCARD = 0.50
GRADE1_JACCARD = 0.25
MIN_RELEVANT_PER_QUERY = 3
RETRIEVE_K = 10
FUSION_POOL_K = 50
HYBRID_ALPHA = 0.5  # same alpha the Notion benchmark used


# --- Data ------------------------------------------------------------------


def load_dataset(corpus_size: int, num_queries: int) -> tuple[list[dict], list[dict]]:
    """First ``corpus_size`` eligible rows -> corpus; later rows -> query jobs.

    Corpus rows need >=2 skills (else qrels grading is meaningless); query jobs
    need >=3 skills. Query jobs are held out (never in the corpus).
    """
    import json as _json

    corpus: list[dict] = []
    queries: list[dict] = []
    with _DATA.open(encoding="utf-8", newline="") as f:
        for row in csv.DictReader(f):
            try:
                skills = [str(s).lower().strip() for s in _json.loads(row["skills"] or "[]")]
            except (ValueError, TypeError):
                continue
            title = row["title"].strip()
            if not title:
                continue
            item = {
                "id": row["job_id"],
                "title": title,
                "skills": skills,
                "bio": row["description"],
                "rating": row["rating"],
            }
            if len(corpus) < corpus_size:
                if len(skills) >= 2:
                    corpus.append(item)
            elif len(queries) < num_queries * 3:  # oversample; qrels filter trims
                if len(skills) >= 3:
                    queries.append(item)
            else:
                break
    return corpus, queries


def build_qrels(
    corpus: list[dict], query_jobs: list[dict], num_queries: int
) -> tuple[list[dict], dict[str, dict[str, int]]]:
    """Grade every corpus profile against each query job by skill Jaccard.

    Keeps only queries with >= MIN_RELEVANT_PER_QUERY relevant profiles, up to
    ``num_queries``. Returns (kept_queries, qrels).
    """
    corpus_skills = [(p["id"], frozenset(p["skills"])) for p in corpus]
    kept, qrels = [], {}
    for job in query_jobs:
        q_skills = frozenset(job["skills"])
        grades: dict[str, int] = {}
        for pid, p_skills in corpus_skills:
            union = len(q_skills | p_skills)
            if union == 0:
                continue
            jaccard = len(q_skills & p_skills) / union
            if jaccard >= GRADE2_JACCARD:
                grades[pid] = 2
            elif jaccard >= GRADE1_JACCARD:
                grades[pid] = 1
        if len(grades) >= MIN_RELEVANT_PER_QUERY:
            kept.append(job)
            qrels[job["id"]] = grades
        if len(kept) >= num_queries:
            break
    return kept, qrels


def query_text(job: dict) -> str:
    """Natural job-posting text (title + description) — NOT the skill list, to
    avoid trivially leaking the qrels definition into the query."""
    return f"{job['title']}. {job['bio']}"[:2000]


# --- Systems ---------------------------------------------------------------


def run_bm25(index: FreelancerBM25Index, queries: list[dict]):
    run, latencies = {}, []
    for job in queries:
        text = query_text(job)
        t0 = time.perf_counter()
        hits = index.search(text, top_k=FUSION_POOL_K)
        latencies.append((time.perf_counter() - t0) * 1000)
        run[job["id"]] = [(h["id"], h["bm25_score"]) for h in hits]
    return run, latencies


def run_sbert(index: SBERTFallbackIndex, queries: list[dict]):
    run, encode_ms, search_ms = {}, [], []
    for job in queries:
        text = query_text(job)
        t0 = time.perf_counter()
        vec = index._encode([text])
        encode_ms.append((time.perf_counter() - t0) * 1000)
        t0 = time.perf_counter()
        import faiss

        if isinstance(index._index, faiss.IndexHNSWFlat):
            index._index.hnsw.efSearch = max(index.ef_search, FUSION_POOL_K)
        scores, ids = index._index.search(vec, FUSION_POOL_K)
        search_ms.append((time.perf_counter() - t0) * 1000)
        run[job["id"]] = [
            (index.freelancer_data[i]["id"], float(s))
            for s, i in zip(scores[0], ids[0])
            if i != -1
        ]
    return run, encode_ms, search_ms


def fuse_hybrid(bm25_run: dict, sbert_run: dict, alpha: float = HYBRID_ALPHA) -> dict:
    """Min-max normalized late fusion over the union of both top-K pools."""

    def norm(pairs):
        if not pairs:
            return {}
        vals = [s for _, s in pairs]
        lo, hi = min(vals), max(vals)
        span = hi - lo
        return {d: ((s - lo) / span if span > 0 else 1.0) for d, s in pairs}

    fused = {}
    for qid in bm25_run:
        b, s = norm(bm25_run[qid]), norm(sbert_run.get(qid, []))
        pool = set(b) | set(s)
        scored = {d: alpha * b.get(d, 0.0) + (1 - alpha) * s.get(d, 0.0) for d in pool}
        fused[qid] = sorted(scored, key=scored.get, reverse=True)
    return fused


# --- Metrics ---------------------------------------------------------------


def per_query_metrics(ranking: list[str], grades: dict[str, int]) -> dict[str, float]:
    return {
        "ndcg@10": ndcg_at_k(ranking, grades, 10),
        "mrr": reciprocal_rank(ranking, grades),
        "p@1": precision_at_k(ranking, grades, 1),
        "p@3": precision_at_k(ranking, grades, 3),
        "p@5": precision_at_k(ranking, grades, 5),
    }


def aggregate(system_run: dict[str, list[str]], qrels: dict) -> dict:
    rows = [per_query_metrics(system_run[qid], qrels[qid]) for qid in qrels]
    out = {}
    n = len(rows)
    for metric in rows[0]:
        vals = np.array([r[metric] for r in rows])
        mean = float(vals.mean())
        ci = float(1.96 * vals.std(ddof=1) / np.sqrt(n)) if n > 1 else 0.0
        out[metric] = {"mean": mean, "ci95": ci, "per_query": vals.tolist()}
    return out


def latency_stats(ms: list[float]) -> dict[str, float]:
    arr = np.array(ms)
    return {
        "p50": float(np.percentile(arr, 50)),
        "p95": float(np.percentile(arr, 95)),
        "p99": float(np.percentile(arr, 99)),
        "mean": float(arr.mean()),
    }


# --- Scale benchmark (1M vectors) -------------------------------------------


def _synthetic_chunks(base: np.ndarray, n_target: int, chunk: int, seed: int):
    """Deterministic 1M-vector stream: real embeddings tiled + Gaussian noise,
    re-normalized. Regenerable so exact-GT and HNSW passes see identical data
    without holding 1.5GB twice."""
    n_base = base.shape[0]
    for ci, start in enumerate(range(0, n_target, chunk)):
        size = min(chunk, n_target - start)
        rng = np.random.default_rng(seed + ci)
        rows = (np.arange(start, start + size) % n_base)
        vecs = base[rows] + rng.standard_normal((size, base.shape[1])).astype(np.float32) * 0.05
        vecs /= np.linalg.norm(vecs, axis=1, keepdims=True)
        yield vecs


def scale_benchmark(
    corpus_emb: np.ndarray, query_emb: np.ndarray, n_target: int, seed: int = 42
) -> dict:
    import faiss

    d = corpus_emb.shape[1]
    chunk = 100_000

    log.info("scale bench: exact ground-truth pass over %d vectors...", n_target)
    flat = faiss.IndexFlatIP(d)
    for vecs in _synthetic_chunks(corpus_emb, n_target, chunk, seed):
        flat.add(vecs)
    t0 = time.perf_counter()
    _, gt_ids = flat.search(query_emb, RETRIEVE_K)
    exact_total_ms = (time.perf_counter() - t0) * 1000
    del flat

    log.info("scale bench: building HNSW (M=32, efC=100) over %d vectors...", n_target)
    hnsw = faiss.IndexHNSWFlat(d, 32, faiss.METRIC_INNER_PRODUCT)
    hnsw.hnsw.efConstruction = 100
    t0 = time.perf_counter()
    for vecs in _synthetic_chunks(corpus_emb, n_target, chunk, seed):
        hnsw.add(vecs)
    build_s = time.perf_counter() - t0
    log.info("HNSW built in %.1fs", build_s)

    sweeps = {}
    for ef in (32, 64, 128):
        hnsw.hnsw.efSearch = ef
        lat, hits = [], 0
        for qi in range(query_emb.shape[0]):
            t0 = time.perf_counter()
            _, ids = hnsw.search(query_emb[qi : qi + 1], RETRIEVE_K)
            lat.append((time.perf_counter() - t0) * 1000)
            hits += len(set(ids[0]) & set(gt_ids[qi]))
        sweeps[f"efSearch={ef}"] = {
            "latency_ms": latency_stats(lat),
            "recall@10": hits / (query_emb.shape[0] * RETRIEVE_K),
        }
    return {
        "n_vectors": n_target,
        "hnsw_build_s": build_s,
        "exact_search_batch_total_ms": exact_total_ms,
        "sweeps": sweeps,
    }


# --- Main ------------------------------------------------------------------


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--corpus-size", type=int, default=20_000)
    parser.add_argument("--num-queries", type=int, default=150)
    parser.add_argument("--scale", type=int, default=1_000_000)
    parser.add_argument("--skip-scale", action="store_true")
    parser.add_argument("--out-dir", type=Path, default=_RESULTS_DIR)
    args = parser.parse_args()

    from scipy.stats import wilcoxon

    t_start = time.perf_counter()
    corpus, query_pool = load_dataset(args.corpus_size, args.num_queries)
    queries, qrels = build_qrels(corpus, query_pool, args.num_queries)
    log.info(
        "corpus=%d profiles, queries=%d (from pool of %d), avg relevant/query=%.1f",
        len(corpus), len(queries), len(query_pool),
        np.mean([len(g) for g in qrels.values()]),
    )

    log.info("building BM25 index...")
    bm25 = FreelancerBM25Index()
    t0 = time.perf_counter()
    bm25.build_index(corpus)
    bm25_build_s = time.perf_counter() - t0

    log.info("building SBERT-ANN index (encoding %d profiles on CPU)...", len(corpus))
    sbert = SBERTFallbackIndex(ann_threshold=10_000)
    t0 = time.perf_counter()
    sbert.build_index(corpus)
    sbert_build_s = time.perf_counter() - t0
    log.info("SBERT index built in %.1fs (kind=%s)", sbert_build_s, sbert.index_kind)

    log.info("running retrieval for %d queries...", len(queries))
    bm25_run, bm25_lat = run_bm25(bm25, queries)
    sbert_run, sbert_enc_lat, sbert_search_lat = run_sbert(sbert, queries)
    hybrid_rankings = fuse_hybrid(bm25_run, sbert_run)

    rankings = {
        "BM25": {q: [d for d, _ in bm25_run[q]] for q in qrels},
        "SBERT-ANN": {q: [d for d, _ in sbert_run[q]] for q in qrels},
        f"Hybrid(a={HYBRID_ALPHA})": hybrid_rankings,
    }
    results = {name: aggregate(run, qrels) for name, run in rankings.items()}

    # paired significance on per-query NDCG@10 vs BM25 baseline
    base = np.array(results["BM25"]["ndcg@10"]["per_query"])
    significance = {}
    for name in rankings:
        if name == "BM25":
            continue
        other = np.array(results[name]["ndcg@10"]["per_query"])
        if np.allclose(base, other):
            significance[f"BM25 vs {name}"] = {"wilcoxon_p": 1.0}
            continue
        stat, p = wilcoxon(base, other)
        significance[f"BM25 vs {name}"] = {"wilcoxon_stat": float(stat), "wilcoxon_p": float(p)}

    latencies = {
        "BM25 (corpus=%d)" % len(corpus): latency_stats(bm25_lat),
        "SBERT encode (query)": latency_stats(sbert_enc_lat),
        "SBERT ANN search (corpus=%d)" % len(corpus): latency_stats(sbert_search_lat),
    }

    scale = None
    if not args.skip_scale:
        corpus_emb = sbert._index.reconstruct_n(0, len(corpus))
        query_emb = sbert._encode([query_text(j) for j in queries[:100]])
        scale = scale_benchmark(np.asarray(corpus_emb), query_emb, args.scale)

    payload = {
        "config": {
            "corpus_size": len(corpus),
            "num_queries": len(queries),
            "qrels_grading": f"skill Jaccard >= {GRADE2_JACCARD} -> 2, >= {GRADE1_JACCARD} -> 1",
            "hybrid_alpha": HYBRID_ALPHA,
            "index_build_s": {"bm25": bm25_build_s, "sbert": sbert_build_s},
        },
        "environment": {
            "cpu": platform.processor(),
            "cores": os.cpu_count(),
            "python": platform.python_version(),
            "os": platform.platform(),
        },
        "metrics": {
            name: {m: {k: v for k, v in vals.items() if k != "per_query"}
                   for m, vals in res.items()}
            for name, res in results.items()
        },
        "significance": significance,
        "latency_ms": latencies,
        "scale_benchmark": scale,
        "total_runtime_s": time.perf_counter() - t_start,
    }

    args.out_dir.mkdir(parents=True, exist_ok=True)
    out_json = args.out_dir / "benchmark_results.json"
    out_json.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    log.info("results written to %s", out_json)
    print(json.dumps(payload["metrics"], indent=2))
    print(json.dumps(significance, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
