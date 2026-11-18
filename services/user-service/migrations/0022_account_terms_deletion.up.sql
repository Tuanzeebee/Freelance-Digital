ALTER TABLE accounts
    ADD COLUMN terms_accepted_version TEXT,
    ADD COLUMN terms_accepted_at TIMESTAMPTZ,
    ADD COLUMN deletion_requested_at TIMESTAMPTZ,
    ADD COLUMN deletion_purge_at TIMESTAMPTZ;

CREATE INDEX idx_accounts_deletion_purge_at ON accounts (deletion_purge_at)
    WHERE deletion_purge_at IS NOT NULL;
