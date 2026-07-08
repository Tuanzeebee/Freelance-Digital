"""Split hygiene (spec §6.2): no file shared between splits, all groups present."""
import pytest

from src import config
from src.pipeline.ingest import load_jsonl

SPLITS = ("train", "val", "test")


@pytest.fixture(scope="module")
def split_pairs():
    data = {s: load_jsonl(config.SPLITS_DIR / f"{s}.jsonl") for s in SPLITS}
    if not all(data.values()):
        pytest.skip("splits not built yet — run ingest/build_negatives/make_splits")
    return data


def file_ids(pairs):
    return {p["id_a"] for p in pairs} | {p["id_b"] for p in pairs}


def test_no_file_overlap_between_splits(split_pairs):
    ids = {s: file_ids(p) for s, p in split_pairs.items()}
    assert not ids["train"] & ids["val"], "file leakage train↔val"
    assert not ids["train"] & ids["test"], "file leakage train↔test"
    assert not ids["val"] & ids["test"], "file leakage val↔test"


def test_all_groups_present_in_each_split(split_pairs):
    for split, pairs in split_pairs.items():
        groups = {p["group"] for p in pairs}
        missing = {"obfuscated", "reimplemented", "coincidental", "unrelated"} - groups
        assert not missing, f"{split} missing groups: {missing}"


def test_coincidental_is_negative_only(split_pairs):
    # §11.6: same-problem pairs are hard negatives, never labeled positive
    for pairs in split_pairs.values():
        for p in pairs:
            if p["group"] == "coincidental":
                assert p["label"] == 0


def test_positive_groups_are_labeled_positive(split_pairs):
    for pairs in split_pairs.values():
        for p in pairs:
            if p["group"] in ("obfuscated", "reimplemented"):
                assert p["label"] == 1
            if p["group"] == "unrelated":
                assert p["label"] == 0
