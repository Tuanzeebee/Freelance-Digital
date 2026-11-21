-- ADR-060 §9.4: a digital asset listing filled from the seller's notes, flat 50 Credits (like job_import).
INSERT INTO billing.ai_actions (code, short_cost, long_cost, long_threshold_chars, max_input_chars) VALUES
    ('asset_draft_fill', 50, 50, 8000, 8000)
ON CONFLICT (code) DO NOTHING;
