DROP TABLE IF EXISTS dispute.evidence_access;
DROP INDEX IF EXISTS dispute.idx_evidence_party;
ALTER TABLE dispute.evidence DROP CONSTRAINT IF EXISTS evidence_staff_only_reason;
ALTER TABLE dispute.evidence DROP COLUMN IF EXISTS visibility_reason;
ALTER TABLE dispute.evidence DROP COLUMN IF EXISTS filename;
