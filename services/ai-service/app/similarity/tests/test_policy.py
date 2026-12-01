"""Bảng chính sách ADR-002 §2.2a — đủ 6 nhánh + biên."""
import pytest

from app.similarity.detection import policy


# --- 6 nhánh của bảng §2.2a ---------------------------------------------------
def test_exact_same_owner_is_self_duplicate():
    assert policy.decide("very_high", same_owner=True, exact=True, files_compared=1) == policy.SELF_DUPLICATE


def test_exact_other_owner_is_reject():
    assert policy.decide("very_high", same_owner=False, exact=True, files_compared=1) == policy.REJECT


def test_very_high_same_owner_is_new_version():
    assert policy.decide("very_high", same_owner=True, files_compared=1) == policy.NEW_VERSION


def test_very_high_other_owner_is_pending_review():
    assert policy.decide("very_high", same_owner=False, files_compared=1) == policy.PENDING_REVIEW


@pytest.mark.parametrize("level", ["medium", "high"])
@pytest.mark.parametrize("same_owner", [True, False])
def test_gray_zone_registers_with_flag(level, same_owner):
    assert policy.decide(level, same_owner=same_owner, files_compared=1) == policy.REGISTER_FLAGGED


@pytest.mark.parametrize("level", ["low", "safe"])
def test_background_noise_passes(level):
    assert policy.decide(level, same_owner=False, files_compared=1) == policy.PASS


# --- biên ----------------------------------------------------------------------
def test_no_match_passes():
    assert policy.decide(None, same_owner=False, files_compared=1) == policy.PASS


def test_exact_wins_over_level():
    # exact được quyết trước mọi band similarity
    assert policy.decide("safe", same_owner=False, exact=True, files_compared=1) == policy.REJECT


def test_unknown_level_passes():
    assert policy.decide("garbage", same_owner=False, files_compared=1) == policy.PASS


# --- nothing compared is never PASS (D-12) ---------------------------------------
@pytest.mark.parametrize("level", [None, "safe", "low", "garbage"])
def test_nothing_compared_is_not_covered(level):
    assert policy.decide(level, same_owner=False, files_compared=0) == policy.NOT_COVERED


def test_exact_duplicate_wins_over_not_covered():
    # the byte hash is a comparison of its own, independent from the similarity reference
    assert policy.decide(None, same_owner=False, files_compared=0, exact=True) == policy.REJECT


def test_files_compared_must_be_given():
    with pytest.raises(TypeError):
        policy.decide(None, same_owner=False)
