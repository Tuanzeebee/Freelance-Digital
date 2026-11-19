DROP INDEX IF EXISTS idx_accounts_deletion_purge_at;

ALTER TABLE accounts
    DROP COLUMN deletion_purge_at,
    DROP COLUMN deletion_requested_at,
    DROP COLUMN terms_accepted_at,
    DROP COLUMN terms_accepted_version;
