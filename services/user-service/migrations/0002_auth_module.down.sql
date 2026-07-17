-- Revert Module 01 Auth & Wallet (Phase 1+2) schema changes.

DROP TABLE IF EXISTS auth_outbox;

DROP INDEX IF EXISTS idx_refresh_tokens_family;
ALTER TABLE refresh_tokens
    DROP COLUMN IF EXISTS family_id,
    DROP COLUMN IF EXISTS prev_id,
    DROP COLUMN IF EXISTS used_at,
    DROP COLUMN IF EXISTS user_agent,
    DROP COLUMN IF EXISTS token_version;

DROP INDEX IF EXISTS one_primary_per_account;
ALTER TABLE account_wallets
    DROP COLUMN IF EXISTS chain_id,
    DROP COLUMN IF EXISTS label;

-- NOTE: cannot restore NOT NULL on email/username if NULL rows were created.
UPDATE accounts SET email = 'deleted+' || id || '@invalid.local' WHERE email IS NULL;
UPDATE accounts SET username = 'user_' || REPLACE(id::text, '-', '') WHERE username IS NULL;
ALTER TABLE accounts ALTER COLUMN email    SET NOT NULL;
ALTER TABLE accounts ALTER COLUMN username SET NOT NULL;

ALTER TABLE accounts DROP CONSTRAINT IF EXISTS accounts_status_check;
ALTER TABLE accounts
    DROP COLUMN IF EXISTS status,
    DROP COLUMN IF EXISTS email_verified_at,
    DROP COLUMN IF EXISTS totp_enabled,
    DROP COLUMN IF EXISTS failed_login_count,
    DROP COLUMN IF EXISTS locked_until,
    DROP COLUMN IF EXISTS token_version;
