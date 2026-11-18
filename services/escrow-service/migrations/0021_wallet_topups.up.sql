-- ADR-054: testnet top-ups confirmed on the Sandbox Bank page. No money is held
-- here and nothing touches the ledger: the faucet sends tokens without value.
CREATE TABLE escrow.wallet_topups (
    id           UUID PRIMARY KEY,
    account_id   UUID NOT NULL,
    chain_id     BIGINT NOT NULL,
    address      TEXT NOT NULL,
    amount_wei   NUMERIC(78,0) NOT NULL CHECK (amount_wei > 0),
    token_hash   BYTEA NOT NULL,
    status       TEXT NOT NULL CHECK (status IN ('CREATED','CONFIRMED','SENT','FAILED','EXPIRED')),
    tx_hash      TEXT,
    reason       TEXT,
    expires_at   TIMESTAMPTZ NOT NULL,
    confirmed_at TIMESTAMPTZ,
    created_at   TIMESTAMPTZ NOT NULL,
    updated_at   TIMESTAMPTZ NOT NULL
);
CREATE INDEX idx_wallet_topups_account ON escrow.wallet_topups(account_id, created_at DESC);
CREATE INDEX idx_wallet_topups_expiring ON escrow.wallet_topups(expires_at) WHERE status = 'CREATED';
