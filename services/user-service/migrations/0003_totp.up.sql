-- Module 01 Auth & Wallet — Phase 4: 2FA / TOTP (spec §2.5).

CREATE TABLE IF NOT EXISTS totp_secrets (
    account_id       UUID PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
    secret_encrypted BYTEA NOT NULL,        -- AES-256-GCM, key from TOTP_ENC_KEY env
    nonce            BYTEA NOT NULL,        -- GCM nonce, unique per encryption
    confirmed_at     TIMESTAMPTZ,           -- NULL = setup started but not confirmed
    last_used_step   BIGINT,                -- anti-replay within the 30s window (§6.5)
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS recovery_codes (
    id         UUID PRIMARY KEY,
    account_id UUID  NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    code_hash  TEXT  NOT NULL,              -- argon2id PHC string, single-use
    used_at    TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_recovery_codes_account
    ON recovery_codes(account_id) WHERE used_at IS NULL;
