DROP INDEX IF EXISTS dispute.idx_strikes_email;
DROP INDEX IF EXISTS dispute.strikes_email_case_subject;
DELETE FROM dispute.strikes WHERE account_id IS NULL;
ALTER TABLE dispute.strikes
    DROP CONSTRAINT IF EXISTS strikes_subject_known,
    DROP COLUMN IF EXISTS email_hash,
    ALTER COLUMN account_id SET NOT NULL;

DROP INDEX IF EXISTS dispute.idx_cases_frozen;
ALTER TABLE dispute.cases
    DROP CONSTRAINT IF EXISTS cases_frozen_once,
    DROP CONSTRAINT IF EXISTS cases_freeze_violation_only,
    DROP COLUMN IF EXISTS awaiting_party,
    DROP COLUMN IF EXISTS escalated_at,
    DROP COLUMN IF EXISTS freeze_reason,
    DROP COLUMN IF EXISTS frozen_until,
    DROP COLUMN IF EXISTS frozen_at;

DROP INDEX IF EXISTS dispute.idx_reports_verify_token;
ALTER TABLE dispute.violation_reports
    DROP CONSTRAINT IF EXISTS reports_token_complete,
    DROP COLUMN IF EXISTS bad_faith_at,
    DROP COLUMN IF EXISTS verify_expires_at,
    DROP COLUMN IF EXISTS verify_token_hash,
    DROP COLUMN IF EXISTS ip_hash;

DROP TABLE IF EXISTS dispute.kyc_accounts;
DROP TABLE IF EXISTS dispute.assets;
