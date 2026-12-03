-- Refresh reuse grace (ADR-010 addendum 04/12/2026) looks up a token's successors by prev_id.
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_prev ON refresh_tokens(prev_id);
