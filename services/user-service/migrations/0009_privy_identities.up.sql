CREATE TABLE IF NOT EXISTS privy_identities (
    account_id     UUID PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
    privy_did      TEXT NOT NULL UNIQUE,      -- Privy DID, never the email (ADR-010 §3.2)
    contact_email  TEXT,                      -- verified email from Privy; NOT accounts.email (UNIQUE)
    linked_methods JSONB NOT NULL DEFAULT '[]',
    synced_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
