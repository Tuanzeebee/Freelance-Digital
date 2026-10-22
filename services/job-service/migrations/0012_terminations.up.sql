-- Wave 3 part B (plan 2026-10-22-dot3-phan-b, Q1-Q3, Q10). A signed contract is no longer cancelled
-- but terminated, by either party, with a reason code and an explanation; the other party may answer
-- once. Both texts are evidence, so they live in an append-only table that feeds the hash chain. A
-- job closed as hired whose contract was terminated can be reopened; each reopening is recorded.
ALTER TABLE job.contracts DROP CONSTRAINT contracts_status_check;
ALTER TABLE job.contracts ADD CONSTRAINT contracts_status_check
  CHECK (status IN ('draft','sent','signed','declined','cancelled','terminated'));
ALTER TABLE job.contracts
  ADD COLUMN terminated_by TEXT NOT NULL DEFAULT '' CHECK (terminated_by IN ('','client','freelancer')),
  ADD COLUMN termination_reason TEXT NOT NULL DEFAULT '';

-- kind termination: who ended the contract, the reason code and the explanation; kind response: the
-- other party's answer (reason_code empty). One of each per contract.
CREATE TABLE job.contract_termination_notes (
  id          UUID PRIMARY KEY,
  contract_id UUID NOT NULL REFERENCES job.contracts(id),
  kind        TEXT NOT NULL CHECK (kind IN ('termination','response')),
  role        TEXT NOT NULL CHECK (role IN ('client','freelancer')),
  account_id  UUID NOT NULL,
  reason_code TEXT NOT NULL DEFAULT '',
  text        TEXT NOT NULL,
  at          TIMESTAMPTZ NOT NULL,
  UNIQUE (contract_id, kind)
);
CREATE INDEX idx_contract_termination_notes_account ON job.contract_termination_notes (account_id);

CREATE TABLE job.job_reopenings (
  id              UUID PRIMARY KEY,
  job_id          UUID NOT NULL REFERENCES job.jobs(id),
  contract_id     UUID NOT NULL REFERENCES job.contracts(id),
  actor_id        UUID NOT NULL,
  deadline_before DATE,
  deadline_after  DATE NOT NULL,
  at              TIMESTAMPTZ NOT NULL
);
CREATE INDEX idx_job_reopenings_job ON job.job_reopenings (job_id, at);
CREATE INDEX idx_job_reopenings_contract ON job.job_reopenings (contract_id);

CREATE TRIGGER contract_termination_notes_append_only BEFORE UPDATE OR DELETE ON job.contract_termination_notes
  FOR EACH ROW EXECUTE FUNCTION job.forbid_mutation();
CREATE TRIGGER contract_termination_notes_no_truncate BEFORE TRUNCATE ON job.contract_termination_notes
  FOR EACH STATEMENT EXECUTE FUNCTION job.forbid_mutation();
CREATE TRIGGER job_reopenings_append_only BEFORE UPDATE OR DELETE ON job.job_reopenings
  FOR EACH ROW EXECUTE FUNCTION job.forbid_mutation();
CREATE TRIGGER job_reopenings_no_truncate BEFORE TRUNCATE ON job.job_reopenings
  FOR EACH STATEMENT EXECUTE FUNCTION job.forbid_mutation();

-- the hash chain takes termination notes (plan Q3)
ALTER TABLE job.chain_events DROP CONSTRAINT chain_events_kind_check;
ALTER TABLE job.chain_events ADD CONSTRAINT chain_events_kind_check CHECK (kind IN ('nda_version','nda_accepted',
  'access','contract_version','contract_signature','contract_status','board_event','termination_note'));
