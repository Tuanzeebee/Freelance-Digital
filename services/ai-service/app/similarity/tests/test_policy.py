"""Bảng chính sách ADR-002 §2.2a — đủ 6 nhánh + biên."""
import pytest

from app.similarity.detection import policy


# --- 6 nhánh của bảng §2.2a ---------------------------------------------------
def test_exact_same_owner_is_self_duplicate():
    assert policy.decide("very_high", same_owner=True, exact=True) == policy.SELF_DUPLICATE


def test_exact_other_owner_is_reject():
    assert policy.decide("very_high", same_owner=False, exact=True) == policy.REJECT


def test_very_high_same_owner_is_new_version():
    assert policy.decide("very_high", same_owner=True) == policy.NEW_VERSION


def test_very_high_other_owner_is_pending_review():
    assert policy.decide("very_high", same_owner=False) == policy.PENDING_REVIEW


@pytest.mark.parametrize("level", ["medium", "high"])
@pytest.mark.parametrize("same_owner", [True, False])
def test_gray_zone_registers_with_flag(level, same_owner):
    assert policy.decide(level, same_owner=same_owner) == policy.REGISTER_FLAGGED


@pytest.mark.parametrize("level", ["low", "safe"])
def test_background_noise_passes(level):
    assert policy.decide(level, same_owner=False) == policy.PASS


# --- biên ----------------------------------------------------------------------
def test_no_match_passes():
    assert policy.decide(None, same_owner=False) == policy.PASS


def test_exact_wins_over_level():
    # exact được quyết trước mọi band similarity
    assert policy.decide("safe", same_owner=False, exact=True) == policy.REJECT


def test_unknown_level_passes():
    assert policy.decide("garbage", same_owner=False) == policy.PASS
