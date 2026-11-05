-- ADR-038 D5/D6 (docs/escrow/01_DESIGN.md §4.3–4.8, §5): the payout executor,
-- admin resolution of stuck commands, the sandbox fingerprint and the demo clock.

-- Who the command pays, fixed when it is created (never the account active at
-- payment time), who caused it, and how an admin resolved it.
ALTER TABLE escrow.provider_commands
    ADD COLUMN account_id         UUID REFERENCES escrow.payout_accounts(id),
    ADD COLUMN created_by         UUID,          -- admin whose resolution caused this command; NULL = system
    ADD COLUMN resolved_by        UUID,
    ADD COLUMN resolved_at        TIMESTAMPTZ,
    ADD COLUMN resolution_outcome TEXT CHECK (resolution_outcome IN ('succeeded', 'failed')),
    ADD COLUMN resolution_reason  TEXT CHECK (char_length(resolution_reason) BETWEEN 10 AND 500),
    ADD COLUMN resolution_ref     TEXT CHECK (char_length(resolution_ref) BETWEEN 1 AND 128),
    ADD CONSTRAINT provider_cmd_payout_has_account CHECK (payout_id IS NULL OR account_id IS NOT NULL),
    -- the resolver is never the admin who caused the command
    ADD CONSTRAINT provider_cmd_resolver_differs CHECK (resolved_by IS NULL OR resolved_by IS DISTINCT FROM created_by),
    ADD CONSTRAINT provider_cmd_resolution_complete CHECK (
        (resolved_by IS NULL) = (resolved_at IS NULL)
        AND (resolved_by IS NULL) = (resolution_outcome IS NULL)
        AND (resolved_by IS NULL) = (resolution_reason IS NULL)
        AND (resolved_by IS NULL) = (resolution_ref IS NULL));
CREATE INDEX idx_provider_cmd_account ON escrow.provider_commands(account_id);
CREATE INDEX idx_provider_cmd_needs_admin ON escrow.provider_commands(updated_at) WHERE status = 'NEEDS_ADMIN';

-- A resent command id must carry the same kind, order, amount, currency and
-- recipient (SHA-256). NULL only on rows written before this migration.
ALTER TABLE escrow.sandbox_operations
    ADD COLUMN fingerprint BYTEA CHECK (length(fingerprint) = 32);

-- "done, but the response was lost" without waiting for a timeout.
ALTER TABLE escrow.sandbox_faults
    DROP CONSTRAINT sandbox_faults_mode_check,
    ADD CONSTRAINT sandbox_faults_mode_check CHECK (mode IN ('ok', 'timeout_then_success', 'timeout_then_not_done',
        'success_response_lost', 'error_5xx', 'reject_4xx', 'latency'));

-- Demo clock (POST /dev/clock, development/test only): forward-only offset
-- added to the escrow usecases' clock. One row.
CREATE TABLE escrow.dev_clock (
    id             BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (id),
    offset_seconds BIGINT NOT NULL CHECK (offset_seconds >= 0),
    updated_at     TIMESTAMPTZ NOT NULL
);
