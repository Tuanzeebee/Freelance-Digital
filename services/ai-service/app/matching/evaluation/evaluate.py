"""Evaluation harness — NDCG@10, MRR, P@5, the exact metrics from the benchmark.

Mirrors the Notion benchmark setup (AI_MATCHING_MODULE.md muc 5.7): each query has
qrels mapping freelancer_id -> relevance grade (0/1/2, by skill overlap).

NOT runnable yet: needs data/matching_pairs.csv, which the later LLM data-generation
phase produces. Expected columns:

    query_id, query_text, language, freelancer_id, relevance

(one row per query-freelancer judgment; queries repeat across rows).

When Vietnamese queries exist, run both paths (BM25 pure vs BM25-translated) to
re-verify the Notion conclusion on FDASmart's own data — the original benchmark
used generic Upwork data.
"""

from __future__ import annotations

import csv
from collections import defaultdict
from pathlib import Path

_DATA_PATH = Path(__file__).resolve().parent.parent / "data" / "matching_pairs.csv"


# --- Metrics ---------------------------------------------------------------
# MRR and P@K are hand-written (sklearn has no implementation); NDCG uses
# sklearn.metrics.ndcg_score as in the benchmark.


def precision_at_k(ranked_ids: list[str], grades: dict[str, int], k: int = 5) -> float:
    """Fraction of the top-k that is relevant (grade > 0)."""
    if k <= 0:
        return 0.0
    top = ranked_ids[:k]
    return sum(1 for doc_id in top if grades.get(doc_id, 0) > 0) / k


def reciprocal_rank(ranked_ids: list[str], grades: dict[str, int]) -> float:
    """1/rank of the first relevant result; 0 if none retrieved."""
    for rank, doc_id in enumerate(ranked_ids, start=1):
        if grades.get(doc_id, 0) > 0:
            return 1.0 / rank
    return 0.0


def ndcg_at_k(ranked_ids: list[str], grades: dict[str, int], k: int = 10) -> float:
    """Graded NDCG@k via sklearn.

    Judged-but-unretrieved docs must count toward the ideal DCG but contribute
    NOTHING to the actual DCG. sklearn ranks purely by y_score, so if the
    retrieved list is shorter than k, appended judged docs would fall inside the
    top-k window and be credited as if retrieved. Zero-grade dummy docs are
    inserted to push them beyond rank k."""
    from sklearn.metrics import ndcg_score  # eval-only dep (see requirements.txt)

    if not any(g > 0 for g in grades.values()):
        return 0.0
    retrieved = list(ranked_ids[:k])
    padding = [None] * max(0, k - len(retrieved))  # grade-0 fillers up to rank k
    unretrieved = [d for d in grades if d not in retrieved]
    docs = retrieved + padding + unretrieved
    if len(docs) < 2:  # ndcg_score needs >1 document
        return 1.0 if grades.get(docs[0], 0) > 0 else 0.0
    y_true = [[grades.get(d, 0) if d is not None else 0 for d in docs]]
    y_score = [[float(len(docs) - i) for i in range(len(docs))]]  # preserve run order
    return float(ndcg_score(y_true, y_score, k=k))


def evaluate_run(
    run: dict[str, list[str]], qrels: dict[str, dict[str, int]]
) -> dict[str, float]:
    """Average NDCG@10 / MRR / P@5 over all judged queries in ``run``.

    ``run``: query_id -> ranked freelancer_ids. ``qrels``: query_id -> grades.
    """
    judged = [qid for qid in run if qid in qrels]
    if not judged:
        raise ValueError("run and qrels share no query_ids")
    return {
        "ndcg@10": sum(ndcg_at_k(run[q], qrels[q], 10) for q in judged) / len(judged),
        "mrr": sum(reciprocal_rank(run[q], qrels[q]) for q in judged) / len(judged),
        "p@5": sum(precision_at_k(run[q], qrels[q], 5) for q in judged) / len(judged),
        "queries": float(len(judged)),
    }


# --- Data loading ----------------------------------------------------------


def load_matching_pairs(
    path: Path = _DATA_PATH,
) -> tuple[dict[str, str], dict[str, dict[str, int]]]:
    """Load queries and qrels from matching_pairs.csv.

    Returns (queries: query_id -> query_text, qrels: query_id -> {freelancer_id: grade}).
    """
    queries: dict[str, str] = {}
    qrels: dict[str, dict[str, int]] = defaultdict(dict)
    with Path(path).open(encoding="utf-8", newline="") as f:
        for row in csv.DictReader(f):
            qid = row["query_id"]
            queries[qid] = row["query_text"]
            qrels[qid][row["freelancer_id"]] = int(row["relevance"])
    return queries, dict(qrels)


if __name__ == "__main__":
    if not _DATA_PATH.exists():
        raise SystemExit(
            f"Chưa có test set: {_DATA_PATH}\n"
            "File này do phase sinh dữ liệu (LLM) tạo ra sau — xem muc 5.7.\n"
            "Khi có file, script sẽ chạy BM25 trên từng query và in NDCG@10/MRR/P@5."
        )

    from app.matching.services.bm25_index import FreelancerBM25Index

    queries, qrels = load_matching_pairs()
    index = FreelancerBM25Index.load(
        Path(__file__).resolve().parent.parent / "data" / "bm25_index.pkl"
    )
    run = {
        qid: [str(r["id"]) for r in index.search(text, top_k=10)]
        for qid, text in queries.items()
    }
    metrics = evaluate_run(run, qrels)
    for name, value in metrics.items():
        print(f"{name}: {value:.4f}")
