-- ADR-054: accounts of the testnet wallet module, projected from
-- account.sandbox_changed. Their listings stay out of the public marketplace.
CREATE TABLE sandbox_accounts (
    account_id UUID PRIMARY KEY,
    sandbox    BOOLEAN NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL
);
