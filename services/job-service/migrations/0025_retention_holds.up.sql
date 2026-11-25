-- Retention holds (ADR-062 G1-G4, closes ADR-041 D21). While a contract has a hold that is not released,
-- the retention round never purges its delivered files (deliveredDueSQL). Unsubmitted files are not held:
-- they were never a delivery. A hold has no expiry; only a release with a reason ends it. Moderators
-- place holds ('moderator'); a job dispute case will place its own ('dispute_case', ADR-062 Giai đoạn 2).
-- Only moderators see holds (G3), and they are not in the contract hash chain: the public proof would
-- reveal that one exists. Rows are never deleted; released_* is written once.
CREATE TABLE IF NOT EXISTS job.retention_holds (
  id             UUID PRIMARY KEY,
  contract_id    UUID NOT NULL REFERENCES job.contracts (id),
  source         TEXT NOT NULL CHECK (source IN ('moderator','dispute_case')),
  source_ref     TEXT CHECK (char_length(source_ref) BETWEEN 1 AND 64),
  reason_code    TEXT NOT NULL CHECK (reason_code IN ('dispute','legal_request','abuse_report','other')),
  reason_text    TEXT NOT NULL CHECK (char_length(reason_text) BETWEEN 1 AND 500),
  placed_by      UUID,
  placed_at      TIMESTAMPTZ NOT NULL,
  released_at    TIMESTAMPTZ,
  released_by    UUID,
  release_reason TEXT CHECK (char_length(release_reason) BETWEEN 1 AND 500),
  CHECK ((source = 'moderator') = (placed_by IS NOT NULL)),
  CHECK ((source = 'dispute_case') = (source_ref IS NOT NULL)),
  CHECK ((released_at IS NULL) = (release_reason IS NULL)),
  CHECK (released_by IS NULL OR released_at IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS idx_retention_holds_active ON job.retention_holds (contract_id) WHERE released_at IS NULL;

-- Append-only except for the one release: released_* goes from NULL to set, nothing else ever changes.
CREATE OR REPLACE FUNCTION job.retention_hold_release_once() RETURNS trigger AS $$
BEGIN
  IF TG_OP <> 'UPDATE' OR OLD.released_at IS NOT NULL
     OR NEW.id <> OLD.id OR NEW.contract_id <> OLD.contract_id OR NEW.source <> OLD.source
     OR NEW.source_ref IS DISTINCT FROM OLD.source_ref OR NEW.reason_code <> OLD.reason_code
     OR NEW.reason_text <> OLD.reason_text OR NEW.placed_by IS DISTINCT FROM OLD.placed_by
     OR NEW.placed_at <> OLD.placed_at OR NEW.released_at IS NULL THEN
    RAISE EXCEPTION 'job.retention_holds: only one release may be recorded';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE OR REPLACE TRIGGER retention_holds_release_once BEFORE UPDATE OR DELETE ON job.retention_holds
  FOR EACH ROW EXECUTE FUNCTION job.retention_hold_release_once();
CREATE OR REPLACE TRIGGER retention_holds_no_truncate BEFORE TRUNCATE ON job.retention_holds
  FOR EACH STATEMENT EXECUTE FUNCTION job.forbid_mutation();
