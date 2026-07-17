-- Module 01 Auth & Wallet (Phase 1+2) — extend RBAC schema with the auth
-- lifecycle required by 01_AUTH_WALLET.md: account status machine, brute-force
-- lockout, token versioning, refresh-token rotation families, and the
-- transactional outbox for RabbitMQ events.

-- ================================================================
-- 1. ACCOUNTS — status machine + security counters
-- ================================================================

ALTER TABLE accounts
    ADD COLUMN IF NOT EXISTS status             TEXT        NOT NULL DEFAULT 'active',
    ADD COLUMN IF NOT EXISTS email_verified_at  TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS totp_enabled       BOOLEAN     NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS failed_login_count INTEGER     NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS locked_until       TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS token_version      INTEGER     NOT NULL DEFAULT 1;

ALTER TABLE accounts
    ADD CONSTRAINT accounts_status_check CHECK (
        status IN ('pending_verification','pending_profile','active','suspended','banned','deleted')
    );

-- Pre-existing accounts were created before email verification existed;
-- grandfather them in as verified so they can still log in.
UPDATE accounts SET email_verified_at = created_at WHERE email_verified_at IS NULL;
UPDATE accounts SET status = 'banned' WHERE is_banned = TRUE;

-- Wallet-only accounts (Phase 3) have no email/username. Uniqueness is
-- preserved: Postgres UNIQUE allows multiple NULLs.
ALTER TABLE accounts ALTER COLUMN email    DROP NOT NULL;
ALTER TABLE accounts ALTER COLUMN username DROP NOT NULL;

-- ================================================================
-- 2. ACCOUNT_WALLETS — chain awareness + single-primary invariant
-- ================================================================

ALTER TABLE account_wallets
    ADD COLUMN IF NOT EXISTS chain_id BIGINT NOT NULL DEFAULT 43113,
    ADD COLUMN IF NOT EXISTS label    TEXT;

-- DEVIATION from spec §2.2 (UNIQUE(address, chain_id)): the existing global
-- UNIQUE(wallet_address) is kept because wallet_blockchain_state's FK depends
-- on it, and it is strictly stronger — an EOA address is chain-agnostic across
-- Avalanche C-Chain networks, so one address still never links to 2 accounts.

CREATE UNIQUE INDEX IF NOT EXISTS one_primary_per_account
    ON account_wallets(account_id) WHERE is_primary;

-- ================================================================
-- 3. REFRESH_TOKENS — rotation family + reuse detection
-- ================================================================

ALTER TABLE refresh_tokens
    ADD COLUMN IF NOT EXISTS family_id     UUID,
    ADD COLUMN IF NOT EXISTS prev_id       UUID,
    ADD COLUMN IF NOT EXISTS used_at       TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS user_agent    TEXT,
    ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 1;

-- Existing tokens each become their own single-member family.
UPDATE refresh_tokens SET family_id = id WHERE family_id IS NULL;
ALTER TABLE refresh_tokens ALTER COLUMN family_id SET NOT NULL;

CREATE INDEX IF NOT EXISTS idx_refresh_tokens_family ON refresh_tokens(family_id);

-- ================================================================
-- 4. TRANSACTIONAL OUTBOX (RabbitMQ events, exchange fdasmart.events)
-- ================================================================

CREATE TABLE IF NOT EXISTS auth_outbox (
    id           UUID PRIMARY KEY,
    routing_key  TEXT        NOT NULL,
    payload      JSONB       NOT NULL DEFAULT '{}',
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    published_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_auth_outbox_unpublished
    ON auth_outbox(created_at) WHERE published_at IS NULL;
