"""asset_draft_fill (ADR-060 §9.4): schema, evidence-only price and license, tags, reference price."""
from __future__ import annotations

import copy
import json

import pytest

from app.assist import schema
from app.assist.prompts import PROMPTS


def F(value, status="found", reason="r"):
    return {"value": value, "status": status, "reason": reason}


DRAFT = {
    "title": F("Next.js SaaS starter với Stripe"),
    "description": F("Bộ khởi đầu SaaS: đăng nhập, thanh toán Stripe, dashboard. Next.js 14, Prisma."),
    "category": F("web-app"),
    "asset_type": F("source_code"),
    "tags": F(["Next.js", " Stripe ", "prisma", "next.js"]),
    "license": F("commercial"),
    "suggested_price_vnd": F(1500000),
    "missing": [],
}


def run(data):
    return json.loads(schema.parse_output("asset_draft_fill", json.dumps(data)))


def test_asset_draft_found_fields_kept_and_tags_tidied():
    out = run(DRAFT)
    assert out["license"]["value"] == "commercial" and out["suggested_price_vnd"]["value"] == 1500000
    assert out["tags"]["value"] == ["next.js", "stripe", "prisma"]
    assert "reference_price_vnd" not in out


def test_asset_draft_price_inferred_becomes_unclear(monkeypatch):
    monkeypatch.setattr(schema, "reference_price", lambda d: None)
    d = copy.deepcopy(DRAFT)
    d["suggested_price_vnd"] = F(900000, "inferred")
    out = run(d)
    assert out["suggested_price_vnd"] == {"value": None, "status": "unclear", "reason": "r"}
    assert "suggested_price_vnd" in out["missing"]


def test_asset_draft_license_inferred_becomes_unclear():
    d = copy.deepcopy(DRAFT)
    d["license"] = F("extended", "inferred")
    out = run(d)
    assert out["license"]["value"] is None and out["license"]["status"] == "unclear"
    assert "license" in out["missing"]


def test_asset_draft_clamps_title_and_tags():
    d = copy.deepcopy(DRAFT)
    d["title"] = F("x" * 300)
    d["tags"] = F([f"tag{i}" for i in range(14)] + ["y" * 50])
    out = run(d)
    assert len(out["title"]["value"]) == 120
    assert len(out["tags"]["value"]) == 10 and all(len(t) <= 32 for t in out["tags"]["value"])


@pytest.mark.parametrize("field,value", [("category", "games"), ("asset_type", "DESIGN"), ("license", "exclusive")])
def test_asset_draft_bad_enum_invalid_output(field, value):
    d = copy.deepcopy(DRAFT)
    d[field] = F(value)
    with pytest.raises(schema.InvalidOutput):
        run(d)


def test_asset_draft_no_price_adds_baseline_reference(monkeypatch):
    seen = {}

    def fake(data):
        seen["description"] = data["description"]["value"]
        return {"value": 1200000, "low": 800000, "high": 2000000, "source": "baseline"}

    monkeypatch.setattr(schema, "reference_price", fake)
    d = copy.deepcopy(DRAFT)
    d["suggested_price_vnd"] = F(None, "unclear")
    out = run(d)
    assert out["suggested_price_vnd"]["value"] is None
    assert out["reference_price_vnd"] == {"value": 1200000, "low": 800000, "high": 2000000, "source": "baseline"}
    assert seen["description"].startswith("Bộ khởi đầu SaaS")


def test_asset_draft_reference_price_missing_artifact_is_none(monkeypatch):
    import app.pricing.service as svc

    def boom():
        raise FileNotFoundError("no artifact")

    monkeypatch.setattr(svc, "get_service", boom)
    assert schema.reference_price(DRAFT) is None


def test_asset_draft_registered_everywhere():
    assert "asset_draft_fill" in schema.JSON_ACTIONS and "asset_draft_fill" in PROMPTS
    rf = schema.response_format("asset_draft_fill")["json_schema"]["schema"]
    assert rf["additionalProperties"] is False and set(rf["required"]) == set(DRAFT)


# Upload-form AI fill (spec 2026-12-07 §3.5): a new category name, only with "other".
def test_asset_draft_new_category_kept_with_other():
    d = copy.deepcopy(DRAFT)
    d["category"] = {**F("other", "inferred"), "new_name": "Chatbot AI"}
    out = run(d)
    assert out["category"]["value"] == "other" and out["category"]["new_name"] == "Chatbot AI"


def test_asset_draft_new_category_dropped_next_to_a_seeded_slug():
    d = copy.deepcopy(DRAFT)
    d["category"] = {**F("web-app"), "new_name": "Something else"}
    assert run(d)["category"]["new_name"] is None


def test_asset_draft_new_category_clamped_and_blank_dropped():
    d = copy.deepcopy(DRAFT)
    d["category"] = {**F("other", "inferred"), "new_name": "y" * 60}
    assert len(run(d)["category"]["new_name"]) == 40
    d["category"] = {**F("other", "inferred"), "new_name": "   "}
    assert run(d)["category"]["new_name"] is None


def test_asset_draft_without_new_name_still_valid():
    out = run(DRAFT)  # replies without the key (older prompt, MCP) still parse
    assert out["category"]["value"] == "web-app" and out["category"]["new_name"] is None


def test_asset_draft_prompt_reads_a_bundle_digest_and_names_a_new_category():
    p = PROMPTS["asset_draft_fill"]
    assert "file tree" in p and "new_name" in p
