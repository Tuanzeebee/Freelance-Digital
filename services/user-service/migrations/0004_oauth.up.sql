-- Module 01 Auth & Wallet — Phase 5: Google OAuth (spec §2.4).

CREATE TABLE IF NOT EXISTS oauth_identities (
    id           UUID PRIMARY KEY,
    account_id   UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    provider     TEXT NOT NULL CHECK (provider IN ('google')),
    provider_uid TEXT NOT NULL,           -- Google 'sub' claim, NEVER the email
    email        TEXT,                    -- informational snapshot at link time
    linked_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (provider, provider_uid)
);

CREATE INDEX IF NOT EXISTS idx_oauth_identities_account ON oauth_identities(account_id);
