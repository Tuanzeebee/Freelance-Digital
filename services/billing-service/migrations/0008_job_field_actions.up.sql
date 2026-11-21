-- ADR-059 (owner, 21/11/2026): AI suggests one field at a time. Deliverables and skills cost 15
-- Credits each; the 50-Credit whole-form job_smart_assist is switched off (kept for its history rows).
INSERT INTO billing.ai_actions (code, short_cost, long_cost, long_threshold_chars, max_input_chars) VALUES
    ('job_suggest_deliverables', 15, 15, 8000, 8000),
    ('job_suggest_skills',       15, 15, 8000, 8000)
ON CONFLICT (code) DO NOTHING;
UPDATE billing.ai_actions SET enabled = FALSE WHERE code = 'job_smart_assist';
