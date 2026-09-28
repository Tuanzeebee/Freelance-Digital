-- Wallet rail (ADR-004 P13): client-reported tx hashes. A hash is only a
-- hint until blockchain-service confirms it; one hash binds to one order.
CREATE TABLE escrow.chain_submissions (
    tx_hash    TEXT PRIMARY KEY CHECK (tx_hash ~ '^0x[0-9a-f]{64}$'),
    order_id   UUID NOT NULL REFERENCES escrow.orders(id),
    event_id   UUID NOT NULL UNIQUE,
    status     TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','CONFIRMED','REJECTED')),
    reason     TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_chain_submissions_order ON escrow.chain_submissions(order_id, created_at DESC);
