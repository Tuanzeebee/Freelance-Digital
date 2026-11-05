-- Rolling back would drop who each command paid and who resolved it: refuse
-- once the executor has made any command, rather than lose that silently.
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM escrow.provider_commands) THEN
        RAISE EXCEPTION '0014 down refused: escrow.provider_commands has rows (account_id, resolutions would be lost)';
    END IF;
END $$;
DROP TABLE IF EXISTS escrow.dev_clock;
DELETE FROM escrow.sandbox_faults WHERE mode = 'success_response_lost';
ALTER TABLE escrow.sandbox_faults
    DROP CONSTRAINT sandbox_faults_mode_check,
    ADD CONSTRAINT sandbox_faults_mode_check CHECK (mode IN ('ok', 'timeout_then_success', 'timeout_then_not_done',
        'error_5xx', 'reject_4xx', 'latency'));
ALTER TABLE escrow.sandbox_operations DROP COLUMN IF EXISTS fingerprint;
DROP INDEX IF EXISTS escrow.idx_provider_cmd_needs_admin;
DROP INDEX IF EXISTS escrow.idx_provider_cmd_account;
ALTER TABLE escrow.provider_commands
    DROP CONSTRAINT IF EXISTS provider_cmd_resolution_complete,
    DROP CONSTRAINT IF EXISTS provider_cmd_resolver_differs,
    DROP CONSTRAINT IF EXISTS provider_cmd_payout_has_account,
    DROP COLUMN IF EXISTS resolution_ref,
    DROP COLUMN IF EXISTS resolution_reason,
    DROP COLUMN IF EXISTS resolution_outcome,
    DROP COLUMN IF EXISTS resolved_at,
    DROP COLUMN IF EXISTS resolved_by,
    DROP COLUMN IF EXISTS created_by,
    DROP COLUMN IF EXISTS account_id;
