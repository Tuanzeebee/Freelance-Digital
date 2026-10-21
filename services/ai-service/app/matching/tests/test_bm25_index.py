"""Unit tests for FreelancerBM25Index (muc 6 step 3), grounded in real data.

The corpus comes from merged_clean.csv via the `real_profiles` fixture. The only
synthetic datum is a single sentinel profile in the add_one test — inherent to
testing insertion (you must probe for a document the corpus did not already contain).
"""

from __future__ import annotations

import sys
import threading

from app.matching.services.bm25_index import FreelancerBM25Index


def _first_profile_with_skills(profiles, min_skills=3):
    for p in profiles:
        if p["title"].strip() and len(p["skills"]) >= min_skills:
            return p
    raise AssertionError("no profile with enough skills in the sample")


def test_search_ranks_relevant_profile_high(real_profiles):
    """Querying with a real profile's own title+skills should surface that profile in
    the top results, and the top hit's skills should overlap the query."""
    index = FreelancerBM25Index()
    index.build_index(real_profiles)

    target = _first_profile_with_skills(real_profiles)
    query = target["title"] + " " + " ".join(target["skills"])

    results = index.search(query, top_k=5)
    result_ids = [r["id"] for r in results]

    assert target["id"] in result_ids, "target profile not retrieved in top-5"

    # The #1 hit must be genuinely relevant: its skills overlap the query tokens.
    query_tokens = {t for t in query.lower().split()}
    top_skill_tokens = {
        tok for skill in results[0]["skills"] for tok in skill.lower().split()
    }
    assert query_tokens & top_skill_tokens, "top result shares no skill token with query"


def test_scores_are_descending(real_profiles):
    index = FreelancerBM25Index()
    index.build_index(real_profiles)

    results = index.search("developer marketing design writing", top_k=10)
    scores = [r["bm25_score"] for r in results]
    assert scores == sorted(scores, reverse=True)


def test_add_one_preserves_existing_and_adds_new(real_profiles):
    subset = real_profiles[:100]
    index = FreelancerBM25Index()
    index.build_index(subset)

    target = _first_profile_with_skills(subset)
    prior_query = target["title"] + " " + " ".join(target["skills"])
    prior_top_id = index.search(prior_query, top_k=1)[0]["id"]

    sentinel = {
        "id": "sentinel-xyz",
        "title": "Zzqx Blockchain Unicorn Specialist",
        "skills": ["zzqxblockchainunicorn"],
        "bio": "unique probe document",
    }
    index.add_one(sentinel)

    assert len(index) == len(subset) + 1
    # The new profile is findable by its unique token...
    assert index.search("zzqxblockchainunicorn", top_k=1)[0]["id"] == "sentinel-xyz"
    # ...and existing data is untouched: the prior query still returns its prior top.
    assert index.search(prior_query, top_k=1)[0]["id"] == prior_top_id


def test_empty_index_returns_empty():
    index = FreelancerBM25Index()
    assert index.search("anything", top_k=5) == []


def test_save_load_roundtrip(real_profiles, tmp_path):
    index = FreelancerBM25Index()
    index.build_index(real_profiles[:100])

    query = "python developer api"
    before = index.search(query, top_k=5)

    path = tmp_path / "bm25.pkl"
    index.save(path)
    reloaded = FreelancerBM25Index.load(path)

    after = reloaded.search(query, top_k=5)
    assert [r["id"] for r in before] == [r["id"] for r in after]
    assert [r["bm25_score"] for r in before] == [r["bm25_score"] for r in after]


def test_upsert_replaces_same_id():
    index = FreelancerBM25Index()
    index.upsert({"id": "a", "title": "Go dev"})
    index.upsert({"id": "a", "title": "Figma designer"})
    assert len(index) == 1
    assert [r["id"] for r in index.search("figma", top_k=3)] == ["a"]


def test_remove_drops_profile():
    index = FreelancerBM25Index()
    index.upsert({"id": "a", "title": "Go dev"})
    assert index.remove("a") is True
    assert len(index) == 0
    assert index.search("go", top_k=3) == []
    assert index.remove("x") is False


def test_save_is_atomic(tmp_path):
    index = FreelancerBM25Index()
    index.upsert({"id": "a", "title": "Go dev", "skills": ["go"]})
    path = tmp_path / "sub" / "bm25.pkl"
    index.save(path)
    assert path.exists()
    assert not path.with_suffix(".tmp").exists()
    assert [p["id"] for p in FreelancerBM25Index.load(path).freelancer_data] == ["a"]


def test_search_is_consistent_while_writes_run():
    """Lock-free search() must score and resolve against ONE snapshot: no IndexError /
    AttributeError while a writer thread upserts and removes (incl. down to empty)."""
    index = FreelancerBM25Index()
    errors: list[BaseException] = []
    stop = threading.Event()

    def reader():
        try:
            while not stop.is_set():
                for hit in index.search("zzqx", top_k=5):
                    assert hit["id"] in {"a", "b", "c"} and "zzqx" in hit["title"]
        except BaseException as exc:  # noqa: BLE001 - surfaced in the main thread
            errors.append(exc)

    old_interval = sys.getswitchinterval()
    sys.setswitchinterval(1e-6)  # make thread interleavings dense
    t = threading.Thread(target=reader)
    t.start()
    try:
        for i in range(300):
            pid = "abc"[i % 3]
            index.upsert({"id": pid, "title": f"zzqx {pid}", "skills": ["zzqx"]})
            index.remove(pid)  # back to empty: data and bm25 must flip together
    finally:
        stop.set()
        t.join()
        sys.setswitchinterval(old_interval)
    assert errors == []


def test_scores_for_returns_corpus_max():
    index = FreelancerBM25Index()
    index.build_index([
        {"id": f"p{i}", "title": title, "skills": [], "bio": ""}
        for i, title in enumerate(["zzqa zzqb", "zzqa", "zzqc", "zzqd", "zzqe"])
    ])
    scores, best = index.scores_for("zzqa zzqb", ["p1", "not-indexed"])
    assert set(scores) == {"p1"}
    assert 0 < scores["p1"] < best
    assert best == index.search("zzqa zzqb", len(index))[0]["bm25_score"]
    assert index.get("p1")["title"] == "zzqa"
    assert index.get("not-indexed") is None
    assert FreelancerBM25Index().scores_for("zzqa", ["p1"]) == ({}, 0.0)
