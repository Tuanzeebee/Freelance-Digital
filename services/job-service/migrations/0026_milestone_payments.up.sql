-- Two-sided milestone payment record (ADR-062 G6-G10). Prova never receives, holds or pays money: the
-- client records that it paid a milestone (declared) and the freelancer confirms or contests it; the
-- freelancer may also record a receipt the client never declared (confirmed without declaration_id).
-- A declaration is the full milestone amount, snapshotted. Rows are append-only evidence in the
-- contract hash chain (kind milestone_payment); a milestone's payment state is derived, never stored.
CREATE TABLE job.milestone_payments (
  id             UUID PRIMARY KEY,
  contract_id    UUID NOT NULL,
  milestone_seq  INT NOT NULL CHECK (milestone_seq BETWEEN 1 AND 5),
  kind           TEXT NOT NULL CHECK (kind IN ('declared','confirmed','contested')),
  account_id     UUID NOT NULL,
  declaration_id UUID UNIQUE REFERENCES job.milestone_payments (id),
  method         TEXT CHECK (method IN ('bank_transfer','cash','other')),
  reference      TEXT CHECK (char_length(reference) BETWEEN 1 AND 64),
  paid_on        DATE,
  amount_vnd     BIGINT CHECK (amount_vnd > 0),
  note           TEXT NOT NULL DEFAULT '' CHECK (char_length(note) <= 500),
  reason         TEXT CHECK (char_length(reason) BETWEEN 1 AND 500),
  at             TIMESTAMPTZ NOT NULL,
  FOREIGN KEY (contract_id, milestone_seq) REFERENCES job.contract_milestones (contract_id, seq),
  CHECK (kind <> 'declared' OR (declaration_id IS NULL AND method IS NOT NULL AND reference IS NOT NULL
    AND paid_on IS NOT NULL AND amount_vnd IS NOT NULL AND reason IS NULL)),
  CHECK (kind <> 'contested' OR (declaration_id IS NOT NULL AND reason IS NOT NULL)),
  CHECK (kind = 'declared' OR (method IS NULL AND reference IS NULL AND paid_on IS NULL AND amount_vnd IS NULL AND note = '')),
  CHECK (kind = 'contested' OR reason IS NULL)
);
CREATE INDEX idx_milestone_payments_milestone ON job.milestone_payments (contract_id, milestone_seq, at);

CREATE TRIGGER milestone_payments_append_only BEFORE UPDATE OR DELETE ON job.milestone_payments
  FOR EACH ROW EXECUTE FUNCTION job.forbid_mutation();
CREATE TRIGGER milestone_payments_no_truncate BEFORE TRUNCATE ON job.milestone_payments
  FOR EACH STATEMENT EXECUTE FUNCTION job.forbid_mutation();

-- G7: at most 3 declarations per milestone (second line behind the usecase, which holds the contract lock).
CREATE FUNCTION job.milestone_payments_declared_cap() RETURNS trigger AS $$
BEGIN
  IF NEW.kind = 'declared' AND (SELECT count(*) FROM job.milestone_payments
      WHERE contract_id = NEW.contract_id AND milestone_seq = NEW.milestone_seq AND kind = 'declared') >= 3 THEN
    RAISE EXCEPTION 'milestone % already has 3 payment declarations', NEW.milestone_seq USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER milestone_payments_declared_cap BEFORE INSERT ON job.milestone_payments
  FOR EACH ROW EXECUTE FUNCTION job.milestone_payments_declared_cap();

ALTER TABLE job.chain_events DROP CONSTRAINT chain_events_kind_check;
ALTER TABLE job.chain_events ADD CONSTRAINT chain_events_kind_check CHECK (kind IN ('nda_version','nda_accepted',
  'access','contract_version','contract_signature','contract_status','board_event','termination_note',
  'start_plan','progress_update','contract_reminder','delivery','delivery_review','milestone_payment'));
