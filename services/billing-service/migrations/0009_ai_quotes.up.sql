-- ADR-060: quotes for AI runs requested over MCP. A quote is priced when created, confirmed by a
-- human (Prova Web or an MCP elicitation signed by mcp-server), then run once.
CREATE TABLE billing.ai_quotes (
    id              UUID PRIMARY KEY,
    account_id      UUID NOT NULL REFERENCES billing.accounts(account_id),
    action          TEXT NOT NULL REFERENCES billing.ai_actions(code),
    input           TEXT,
    lang            TEXT NOT NULL DEFAULT '' CHECK (lang IN ('', 'vi', 'en')),
    input_hash      BYTEA NOT NULL,
    cost            INT  NOT NULL CHECK (cost > 0),
    client_id       TEXT NOT NULL DEFAULT '',
    status          TEXT NOT NULL CHECK (status IN ('pending','confirmed','consumed','expired','cancelled')),
    confirm_channel TEXT CHECK (confirm_channel IN ('elicitation','web')),
    created_at      TIMESTAMPTZ NOT NULL,
    expires_at      TIMESTAMPTZ NOT NULL,
    confirmed_at    TIMESTAMPTZ,
    consumed_at     TIMESTAMPTZ,
    generation_id   UUID UNIQUE REFERENCES billing.ai_generations(id)
);
CREATE INDEX idx_ai_quotes_account ON billing.ai_quotes(account_id, created_at DESC);
CREATE INDEX idx_ai_quotes_open ON billing.ai_quotes(expires_at) WHERE status IN ('pending','confirmed');
CREATE INDEX idx_ai_quotes_action ON billing.ai_quotes(action);
CREATE INDEX idx_ai_quotes_input ON billing.ai_quotes(created_at) WHERE input IS NOT NULL;
