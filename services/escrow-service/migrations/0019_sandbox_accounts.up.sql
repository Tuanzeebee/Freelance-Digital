-- ADR-054: who may use the testnet wallet module, projected from
-- account.sandbox_changed. A seller's role is not in the buyer's token.
CREATE TABLE escrow.sandbox_accounts (
    account_id UUID PRIMARY KEY,
    sandbox    BOOLEAN NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL
);
