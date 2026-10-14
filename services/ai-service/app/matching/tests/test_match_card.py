"""profile.match_card handling: card -> profile mapping, upsert/remove + persistence."""

from __future__ import annotations

import asyncio
import json

import pytest

import app.matching.router as matching_router
from app.matching.consumer import handle_message
from app.matching.services.bm25_index import FreelancerBM25Index


def _card(**over):
    card = {
        "account_id": "acc-1",
        "username": "alice",
        "display_name": "Alice N",
        "avatar_url": "https://cdn/x.png",
        "headline": "Figma UI designer",
        "bio": "Ten years of design",
        "skills": ["Figma", "UI"],
        "rating": 4.5,
        "rating_count": 3,
        "active": True,
        "at": "2026-10-13T00:00:00Z",
    }
    card.update(over)
    return card


@pytest.fixture()
def index(tmp_path, monkeypatch):
    idx = FreelancerBM25Index()
    monkeypatch.setattr(matching_router, "_bm25_index", idx)
    monkeypatch.setattr(matching_router, "_INDEX_PATH", tmp_path / "bm25.pkl")
    return idx


def test_card_to_profile_maps_fields_and_falls_back_to_display_name():
    p = matching_router.card_to_profile(_card())
    assert p["id"] == "acc-1" and p["title"] == "Figma UI designer"
    assert p["username"] == "alice" and p["rating"] == 4.5 and p["completion_rate"] == 0.0
    assert matching_router.card_to_profile(_card(headline=""))["title"] == "Alice N"


def test_apply_match_card_active_upserts_and_persists(index, tmp_path):
    matching_router.apply_match_card(_card())
    assert (tmp_path / "bm25.pkl").exists()
    assert FreelancerBM25Index.load(tmp_path / "bm25.pkl").freelancer_data[0]["username"] == "alice"
    matching_router.apply_match_card(_card(headline="Rust dev"))  # idempotent replace
    assert len(index) == 1


def test_apply_match_card_inactive_removes(index, tmp_path):
    matching_router.apply_match_card(_card())
    matching_router.apply_match_card(_card(active=False))
    assert len(index) == 0
    assert len(FreelancerBM25Index.load(tmp_path / "bm25.pkl")) == 0
    matching_router.apply_match_card(_card(account_id="ghost", active=False))  # unknown id: no-op
    assert len(index) == 0


def _run(body: bytes) -> None:
    asyncio.run(handle_message(body))


def test_handle_message_applies_valid_card(index):
    _run(json.dumps(_card()).encode())
    assert len(index) == 1


@pytest.mark.parametrize("body", [b"{not json", b"[]", json.dumps({"username": "x"}).encode()])
def test_handle_message_drops_bad_payloads(index, body):
    _run(body)  # must not raise
    assert len(index) == 0


def test_handle_message_swallows_apply_failure(index, monkeypatch):
    """A card that crashes the rebuild is logged and dropped (message.process() then acks)."""
    def boom(_card):
        raise RuntimeError("rebuild exploded")

    monkeypatch.setattr(matching_router, "apply_match_card", boom)
    _run(json.dumps(_card()).encode())  # must not raise
    assert len(index) == 0
