"""JSON output of the job actions (ADR-059): job_smart_assist and job_import.

OpenAI gets a strict JSON schema without length/range keywords (strict mode rejects some of them);
pydantic checks enums and day ranges here, and clamps over-long text and lists to the limits
job-service accepts (validate.go) instead of failing a paid run over an 11th deliverable.
Anything that still does not fit raises InvalidOutput, which billing refunds.
"""
from __future__ import annotations

import json
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, ValidationError

JSON_ACTIONS = frozenset({"job_smart_assist", "job_import", "job_suggest_deliverables", "job_suggest_skills",
                          "asset_draft_fill"})
# D11: only stated in the document (found) or flagged (unclear), never guessed (inferred).
EVIDENCE_FIELDS = ("budget_min_vnd", "budget_max_vnd", "level", "project_type")
# ADR-060 §9.4: an asset's price and license follow the same rule.
ASSET_EVIDENCE_FIELDS = ("suggested_price_vnd", "license")


class InvalidOutput(ValueError):
    """The model's reply is not JSON of the action's schema."""


def _clamp(n: int):
    return AfterValidator(lambda v: v[:n] if v is not None else v)


Status = Literal["found", "inferred", "unclear"]
Reason = Annotated[str, _clamp(300)]
Days = Annotated[int, Field(ge=1, le=365)]
Money = Annotated[int, Field(ge=0)]


class _M(BaseModel):
    model_config = ConfigDict(extra="ignore")


class TitleF(_M):
    value: Annotated[str, _clamp(120)] | None
    status: Status
    reason: Reason


class DescriptionF(_M):
    value: Annotated[str, _clamp(5000)] | None
    status: Status
    reason: Reason


class AudienceF(_M):
    value: Annotated[str, _clamp(300)] | None
    status: Status
    reason: Reason


class CategoryF(_M):
    value: Literal["design", "programming", "blockchain", "writing", "marketing", "music"] | None
    status: Status
    reason: Reason


class ProjectTypeF(_M):
    value: Literal["one_time", "long_term"] | None
    status: Status
    reason: Reason


class LevelF(_M):
    value: Literal["beginner", "intermediate", "expert"] | None
    status: Status
    reason: Reason


class MoneyF(_M):
    value: Money | None
    status: Status
    reason: Reason


class BoolF(_M):
    value: bool | None
    status: Status
    reason: Reason


class SkillsF(_M):
    value: Annotated[list[Annotated[str, _clamp(50)]], _clamp(15)] | None
    status: Status
    reason: Reason


class DaysF(_M):
    value: Days | None
    status: Status
    reason: Reason


class Deliverable(_M):
    name: Annotated[str, _clamp(200)]
    explanation: Annotated[str, _clamp(500)]
    expected_result: Annotated[str, _clamp(500)]
    status: Status


Deliverables = Annotated[list[Deliverable], _clamp(10)]
Missing = Annotated[list[Annotated[str, _clamp(100)]], _clamp(20)]


class AssistOut(_M):
    level: LevelF
    skills: SkillsF
    deliverables: Deliverables
    target_audience: AudienceF
    effort_days: DaysF
    duration_days: DaysF
    missing: Missing


class ImportOut(AssistOut):
    title: TitleF
    category: CategoryF
    project_type: ProjectTypeF
    description: DescriptionF
    budget_min_vnd: MoneyF
    budget_max_vnd: MoneyF
    nda_required: BoolF


class DeliverablesOut(_M):
    """job_suggest_deliverables (15 Credits): only the deliverables list."""
    deliverables: Deliverables
    missing: Missing


class SkillsOut(_M):
    """job_suggest_skills (15 Credits): skills and the level they imply."""
    skills: SkillsF
    level: LevelF


# ADR-060 §9.4: asset_draft_fill (50 Credits). Enums and limits are asset-service's
# (upload_usecase.go, migration 0003 categories); a reply outside them is InvalidOutput (refunded).
class AssetTitleF(_M):
    value: Annotated[str, _clamp(120)] | None
    status: Status
    reason: Reason


class AssetCategoryF(_M):
    value: Literal["web-app", "dashboard-admin", "landing-page", "ecommerce", "mobile-app", "api-backend",
                   "smart-contract", "automation-workflow", "ui-kit", "other"] | None
    status: Status
    reason: Reason
    # Upload-form AI fill (spec 2026-12-07 §3.5): a short name when no seeded slug fits ("other").
    new_name: Annotated[str, _clamp(40)] | None = None


class AssetTypeF(_M):
    value: Literal["source_code", "template_web", "mobile_app", "workflow"] | None
    status: Status
    reason: Reason


class AssetLicenseF(_M):
    value: Literal["personal", "commercial", "extended"] | None
    status: Status
    reason: Reason


class TagsF(_M):
    value: Annotated[list[Annotated[str, _clamp(32)]], _clamp(10)] | None
    status: Status
    reason: Reason


class AssetDraftOut(_M):
    title: AssetTitleF
    description: DescriptionF
    category: AssetCategoryF
    asset_type: AssetTypeF
    tags: TagsF
    license: AssetLicenseF
    suggested_price_vnd: MoneyF
    missing: Missing


MODELS: dict[str, type[_M]] = {
    "job_smart_assist": AssistOut,  # off since billing 0008, kept so a late reply still parses
    "job_import": ImportOut,
    "job_suggest_deliverables": DeliverablesOut,
    "job_suggest_skills": SkillsOut,
    "asset_draft_fill": AssetDraftOut,
}

_DROP = {"title", "default", "maxLength", "minLength", "maxItems", "minItems", "minimum", "maximum",
         "exclusiveMinimum", "exclusiveMaximum", "format", "pattern"}


def _strict(node):
    """OpenAI strict mode: every object lists all its properties as required, no extra keys."""
    if isinstance(node, list):
        return [_strict(x) for x in node]
    if not isinstance(node, dict):
        return node
    out = {k: _strict(v) for k, v in node.items() if k not in _DROP or k == "properties"}
    if "properties" in out:
        out["properties"] = {k: _strict(v) for k, v in node["properties"].items()}
        out["required"] = list(out["properties"])
        out["additionalProperties"] = False
    return out


def response_format(action: str) -> dict:
    schema = _strict(MODELS[action].model_json_schema())
    return {"type": "json_schema", "json_schema": {"name": action, "strict": True, "schema": schema}}


def enforce_evidence(data: dict, fields: tuple[str, ...] = EVIDENCE_FIELDS) -> dict:
    missing = data["missing"]
    for k in fields:
        f = data[k]
        if f["status"] == "inferred" or f["value"] is None:
            f["value"], f["status"] = None, "unclear"
            if k not in missing:
                missing.append(k)
    return data


def strip_assist(data: dict) -> dict:
    """Smart Assist reasons from the user's own form: everything it returns is a suggestion."""
    for v in data.values():
        if isinstance(v, dict) and "status" in v:
            v["status"] = "inferred"
    for d in data.get("deliverables", []):
        d["status"] = "inferred"
    return data


def parse_output(action: str, raw: str) -> str:
    try:
        data = MODELS[action].model_validate_json(raw).model_dump()
    except ValidationError:
        raise InvalidOutput(action) from None  # from None: the error quotes the model's text
    if action == "job_import":
        data = enforce_evidence(data)
    elif action == "asset_draft_fill":
        data = enforce_evidence(data, ASSET_EVIDENCE_FIELDS)
        data["tags"]["value"] = _tidy_tags(data["tags"]["value"])
        cat = data["category"]
        name = (cat["new_name"] or "").strip()
        cat["new_name"] = name if name and cat["value"] == "other" else None
        if data["suggested_price_vnd"]["value"] is None:
            data["reference_price_vnd"] = reference_price(data)
    else:
        data = strip_assist(data)
    return json.dumps(data, ensure_ascii=False)


def _tidy_tags(tags: list[str] | None) -> list[str] | None:
    """asset-service lowercases and trims tags and refuses empty ones."""
    if tags is None:
        return None
    out: list[str] = []
    for t in tags:
        t = t.strip().lower()
        if t and t not in out:
            out.append(t)
    return out


def reference_price(data: dict) -> dict | None:
    """'Giá tham khảo' when the document states no price: the pricing baseline (median per
    category, app/pricing), never stored as the asset's price. None when pricing is not loaded."""
    try:
        from app.pricing.schemas import SuggestPriceRequest
        from app.pricing.service import get_service

        res = get_service().suggest(SuggestPriceRequest(asset_type="SOURCE_CODE",
                                                        description=data["description"]["value"] or ""))
    except Exception:  # noqa: BLE001 — a missing artifact only drops the hint
        return None
    return {"value": res.suggested_price, "low": res.price_range.p25, "high": res.price_range.p75,
            "source": res.pricing_source}
