-- ADR-059: AI Smart Job Posting. Both actions answer with JSON and cost a flat 50 Credits.
INSERT INTO billing.ai_actions (code, short_cost, long_cost, long_threshold_chars, max_input_chars) VALUES
    ('job_smart_assist', 50, 50, 8000, 8000),
    ('job_import',       50, 50, 8000, 8000)
ON CONFLICT (code) DO NOTHING;
