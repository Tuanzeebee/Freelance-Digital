-- ADR-054: wallet orders held by ProvaEscrow. They stay on the ONCHAIN_WALLET
-- rail (payment.completed consumers validate the rail); this row is what makes
-- an order contract-held instead of paid to the treasury.
CREATE TABLE escrow.contract_orders (
    order_id          UUID PRIMARY KEY REFERENCES escrow.orders(id),
    chain_id          BIGINT NOT NULL,
    contract          TEXT NOT NULL,
    seller_wallet     TEXT NOT NULL,
    seller_account_id UUID NOT NULL REFERENCES escrow.payout_accounts(id),
    quote_deadline    TIMESTAMPTZ NOT NULL,
    quote_signature   TEXT,
    created_at        TIMESTAMPTZ NOT NULL
);
CREATE INDEX idx_contract_orders_account ON escrow.contract_orders(seller_account_id);

-- One on-chain release or refund. command_id is the payout or refund id, and
-- the contract refuses a command id twice, so a resend cannot pay twice.
CREATE TABLE escrow.chain_dispatches (
    command_id      UUID PRIMARY KEY,
    kind            TEXT NOT NULL CHECK (kind IN ('release','refund')),
    order_id        UUID NOT NULL REFERENCES escrow.orders(id),
    payout_id       UUID UNIQUE REFERENCES escrow.payouts(id),
    refund_id       UUID UNIQUE REFERENCES escrow.refunds(id),
    seller_amount   NUMERIC(78,0) NOT NULL DEFAULT 0 CHECK (seller_amount >= 0),
    fee             NUMERIC(78,0) NOT NULL DEFAULT 0 CHECK (fee >= 0),
    amount          NUMERIC(78,0) NOT NULL DEFAULT 0 CHECK (amount >= 0),
    status          TEXT NOT NULL CHECK (status IN ('DISPATCHED','SUCCEEDED','FAILED')),
    tx_hash         TEXT,
    reason          TEXT,
    attempts        INTEGER NOT NULL DEFAULT 1,
    next_attempt_at TIMESTAMPTZ NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL,
    updated_at      TIMESTAMPTZ NOT NULL,
    CHECK ((kind = 'release' AND payout_id IS NOT NULL AND refund_id IS NULL)
        OR (kind = 'refund' AND refund_id IS NOT NULL AND payout_id IS NULL))
);
CREATE INDEX idx_chain_dispatches_order ON escrow.chain_dispatches(order_id);
CREATE INDEX idx_chain_dispatches_due ON escrow.chain_dispatches(next_attempt_at) WHERE status = 'DISPATCHED';
