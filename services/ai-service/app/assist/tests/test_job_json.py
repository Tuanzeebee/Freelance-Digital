"""JSON job actions (ADR-059): schema, evidence-only fields, generator JSON mode, consumer mapping."""
from __future__ import annotations

import copy
import json

import pytest

from app.assist import consumer, generator, schema
from app.assist.tests.test_assist import fake_client, no_sleep


def F(value, status="found", reason="r"):
    return {"value": value, "status": status, "reason": reason}


IMPORT = {
    "title": F("Thiết kế logo quán cà phê"),
    "category": F("design"),
    "project_type": F("one_time"),
    "description": F("Cần logo và bộ nhận diện cho quán cà phê ở Đà Nẵng."),
    "budget_min_vnd": F(3000000),
    "budget_max_vnd": F(5000000),
    "nda_required": F(False, "inferred"),
    "level": F("intermediate"),
    "skills": F(["Illustrator", "Branding"]),
    "deliverables": [
        {"name": "Logo", "explanation": "Biểu tượng chính", "expected_result": "File AI, SVG, PNG", "status": "found"}
    ],
    "target_audience": F("Khách 18–30 tuổi", "inferred"),
    "effort_days": F(5, "inferred"),
    "duration_days": F(14, "inferred"),
    "missing": [],
}

ASSIST = {
    "level": F("expert", "found"),
    "skills": F(["Figma"], "found"),
    "deliverables": [{"name": "Wireframe", "explanation": "Khung", "expected_result": "Figma", "status": "found"}],
    "target_audience": F("Chủ shop online"),
    "effort_days": F(8),
    "duration_days": F(20),
    "missing": [],
}


def parsed(action, data):
    return json.loads(schema.parse_output(action, json.dumps(data)))


def test_import_valid_output_passes():
    out = parsed("job_import", IMPORT)
    assert out["title"]["value"] == "Thiết kế logo quán cà phê"
    assert out["budget_min_vnd"] == F(3000000)
    assert out["deliverables"][0]["name"] == "Logo"


def test_import_inferred_budget_level_type_become_unclear():
    data = copy.deepcopy(IMPORT)
    for k, v in (("budget_min_vnd", 1), ("budget_max_vnd", 2), ("level", "expert"), ("project_type", "long_term")):
        data[k] = F(v, "inferred")
    data["missing"] = ["level"]
    out = parsed("job_import", data)
    for k in schema.EVIDENCE_FIELDS:
        assert out[k]["value"] is None and out[k]["status"] == "unclear", k
    assert sorted(out["missing"]) == sorted(schema.EVIDENCE_FIELDS)  # no duplicate "level"


def test_import_null_evidence_field_is_unclear_and_missing():
    data = copy.deepcopy(IMPORT)
    data["budget_max_vnd"] = F(None, "found")
    out = parsed("job_import", data)
    assert out["budget_max_vnd"]["status"] == "unclear" and "budget_max_vnd" in out["missing"]


def test_import_found_evidence_fields_kept():
    data = copy.deepcopy(IMPORT)
    data["level"] = F("expert", "found")
    assert parsed("job_import", data)["level"] == F("expert", "found")


def test_assist_drops_budget_and_project_type():
    data = copy.deepcopy(ASSIST)
    data["budget_min_vnd"] = F(1, "inferred")
    data["project_type"] = F("one_time", "inferred")
    out = parsed("job_smart_assist", data)
    assert "budget_min_vnd" not in out and "project_type" not in out
    assert out["level"]["value"] == "expert"
    assert out["level"]["status"] == "inferred" and out["deliverables"][0]["status"] == "inferred"


def test_long_text_and_lists_are_clamped():
    data = copy.deepcopy(IMPORT)
    data["title"] = F("x" * 300)
    data["skills"] = F([f"s{i}" for i in range(20)])
    data["deliverables"] = [dict(IMPORT["deliverables"][0], name=f"d{i}" + "y" * 300) for i in range(11)]
    out = parsed("job_import", data)
    assert len(out["title"]["value"]) == 120
    assert len(out["skills"]["value"]) == 15
    assert len(out["deliverables"]) == 10 and all(len(d["name"]) == 200 for d in out["deliverables"])


@pytest.mark.parametrize(
    "mutate",
    [
        lambda d: d.update(category=F("food")),
        lambda d: d.update(level=F("senior")),
        lambda d: d.update(effort_days=F(366)),
        lambda d: d.update(duration_days=F(0)),
        lambda d: d.update(budget_min_vnd=F(-1)),
        lambda d: d.pop("missing"),
        lambda d: d.update(title=F("x", "maybe")),
    ],
)
def test_bad_output_is_invalid(mutate):
    data = copy.deepcopy(IMPORT)
    mutate(data)
    with pytest.raises(schema.InvalidOutput):
        schema.parse_output("job_import", json.dumps(data))


def test_invalid_json_is_invalid():
    with pytest.raises(schema.InvalidOutput):
        schema.parse_output("job_import", "Here is your job: {")


def test_response_format_is_strict_json_schema():
    rf = schema.response_format("job_import")
    assert rf["type"] == "json_schema" and rf["json_schema"]["strict"] is True
    root = rf["json_schema"]["schema"]
    assert root["additionalProperties"] is False
    assert set(root["required"]) == set(root["properties"])
    assert "maxLength" not in json.dumps(root)  # constraints are checked locally, not sent


def test_generate_json_action_sends_response_format():
    client, comp = fake_client(json.dumps(IMPORT), "Brief mới")
    out = generator.generate("job_import", "tài liệu", "vi", client, "m", sleep=no_sleep)
    assert json.loads(out)["title"]["value"] == IMPORT["title"]["value"]
    assert comp.calls[0]["response_format"]["json_schema"]["name"] == "job_import"
    generator.generate("job_brief_optimize", "brief", "vi", client, "m", sleep=no_sleep)
    assert "response_format" not in comp.calls[1]


def test_invalid_output_not_retried():
    client, comp = fake_client("not json", "not json")
    with pytest.raises(generator.GenerateError) as e:
        generator.generate("job_smart_assist", "{}", "vi", client, "m", sleep=no_sleep)
    assert e.value.code == "invalid_output" and len(comp.calls) == 1


def test_handle_request_maps_invalid_output():
    client, _ = fake_client("{}")
    r = consumer.handle_request(
        {"generation_id": "g9", "action": "job_import", "input": "doc", "lang": "vi"}, client, "m", sleep=no_sleep
    )
    assert r == {"generation_id": "g9", "ok": False, "error_code": "invalid_output"}


def test_prompts_exist_for_json_actions():
    from app.assist.prompts import PROMPTS

    for a in schema.JSON_ACTIONS:
        assert a in PROMPTS and "JSON" in PROMPTS[a]
    assert "null" in PROMPTS["job_import"] and "unclear" in PROMPTS["job_import"]


def test_suggest_deliverables_only_deliverables():
    data = {"deliverables": ASSIST["deliverables"], "missing": ["Số trang"], "skills": F(["X"])}
    out = parsed("job_suggest_deliverables", data)
    assert set(out) == {"deliverables", "missing"} and out["deliverables"][0]["status"] == "inferred"


def test_suggest_skills_skills_and_level():
    out = parsed("job_suggest_skills", {"skills": F(["Figma", "UI Design"], "found"), "level": F("beginner", "found")})
    assert set(out) == {"skills", "level"}
    assert out["skills"]["value"] == ["Figma", "UI Design"] and out["skills"]["status"] == "inferred"


def test_suggest_skills_bad_level_is_invalid():
    with pytest.raises(schema.InvalidOutput):
        schema.parse_output("job_suggest_skills", json.dumps({"skills": F(["A"]), "level": F("guru")}))


def test_field_actions_have_strict_schemas_and_prompts():
    from app.assist.prompts import PROMPTS

    for a in ("job_suggest_deliverables", "job_suggest_skills"):
        assert a in schema.JSON_ACTIONS and a in PROMPTS and "JSON" in PROMPTS[a]
        root = schema.response_format(a)["json_schema"]["schema"]
        assert root["additionalProperties"] is False and set(root["required"]) == set(root["properties"])
