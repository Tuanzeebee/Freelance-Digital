"""Stage-1 recall gate (spec §9): recall@TOP_K >= 0.95 on known TRAIN positives.

Only train pairs are used here — test stays untouched until Phase D (§6).
"""
import pytest

from src import config
from src.core.lsh import FingerprintLSH
from src.core.winnow import fingerprint_set, winnow
from src.frontend.normalize import normalize
from src.pipeline.ingest import load_jsonl


@pytest.fixture(scope="module")
def train_setup():
    pairs = [p for p in load_jsonl(config.SPLITS_DIR / "train.jsonl") if p["label"] == 1]
    if not pairs:
        pytest.skip("train split not built yet")
    files = load_jsonl(config.INTERIM_DIR / "files.jsonl") + load_jsonl(
        config.INTERIM_DIR / "files_codenet.jsonl"
    )
    needed = {p["id_a"] for p in pairs} | {p["id_b"] for p in pairs}
    docs = {f["id"]: f for f in files if f["id"] in needed}

    fps: dict[str, set[int]] = {}
    for doc_id, f in docs.items():
        tokens, _ = normalize(f["text"], f["lang"])
        fps[doc_id] = fingerprint_set(winnow(tokens))

    index = FingerprintLSH()
    for doc_id, s in fps.items():
        index.add(doc_id, s)
    return pairs, fps, index


def test_recall_at_topk_on_train_positives(train_setup):
    pairs, fps, index = train_setup
    hit = total = 0
    for p in pairs:
        a, b = p["id_a"], p["id_b"]
        if not fps.get(a) or not fps.get(b):
            continue
        total += 1
        candidates = {doc for doc, _ in index.query(fps[a], exclude=a)}
        if b in candidates:
            hit += 1
    recall = hit / total if total else 0.0
    print(f"\nStage-1 recall@{config.TOP_K} on {total} train positives: {recall:.4f}")
    assert recall >= config.LSH_RECALL_TARGET, f"recall {recall:.4f} < {config.LSH_RECALL_TARGET}"


def test_lsh_is_reproducible_same_seed(train_setup):
    pairs, fps, _ = train_setup
    sample = [p["id_a"] for p in pairs[:5]]
    a = FingerprintLSH()
    b = FingerprintLSH()
    for doc_id in sample:
        a.add(doc_id, fps[doc_id])
        b.add(doc_id, fps[doc_id])
    probe = fps[sample[0]]
    assert a.query(probe) == b.query(probe)
