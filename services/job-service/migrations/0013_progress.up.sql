-- Wave 3 part C (plan 2026-10-22-dot3-phan-c, Q1, Q2, Q6, Q8). After signing, the freelancer confirms
-- when they start and posts progress updates; job-service reminds a silent freelancer by level. All
-- three are evidence, append-only, and feed the hash chain.
CREATE TABLE job.contract_start_plans (
  id          UUID PRIMARY KEY,
  contract_id UUID NOT NULL REFERENCES job.contracts(id),
  account_id  UUID NOT NULL,
  start_date  DATE NOT NULL,
  note        TEXT NOT NULL DEFAULT '',
  at          TIMESTAMPTZ NOT NULL
);
CREATE INDEX idx_contract_start_plans_contract ON job.contract_start_plans (contract_id, at);

CREATE TABLE job.contract_progress_updates (
  id            UUID PRIMARY KEY,
  contract_id   UUID NOT NULL REFERENCES job.contracts(id),
  account_id    UUID NOT NULL,
  note          TEXT NOT NULL,
  expected_date DATE,
  at            TIMESTAMPTZ NOT NULL
);
CREATE INDEX idx_contract_progress_updates_contract ON job.contract_progress_updates (contract_id, at);

-- One row per reminder sent. The unique key is what keeps a re-run or a second pod from sending it
-- twice; anchor names what the reminder is about ('signed', 'plan:<id>', 'due:<date>'), so editing the
-- start plan or a milestone date starts a new series. milestone_seq is 0 when no milestone is meant.
CREATE TABLE job.contract_reminders (
  id            UUID PRIMARY KEY,
  contract_id   UUID NOT NULL REFERENCES job.contracts(id),
  kind          TEXT NOT NULL CHECK (kind IN ('plan_missing','start_due','start_overdue','start_final',
                  'milestone_due_soon','milestone_overdue')),
  level         SMALLINT NOT NULL CHECK (level BETWEEN 1 AND 3),
  milestone_seq INT NOT NULL DEFAULT 0 CHECK (milestone_seq >= 0),
  anchor        TEXT NOT NULL,
  at            TIMESTAMPTZ NOT NULL,
  UNIQUE (contract_id, kind, milestone_seq, anchor)
);
CREATE INDEX idx_contract_reminders_contract_at ON job.contract_reminders (contract_id, at);

CREATE TRIGGER contract_start_plans_append_only BEFORE UPDATE OR DELETE ON job.contract_start_plans
  FOR EACH ROW EXECUTE FUNCTION job.forbid_mutation();
CREATE TRIGGER contract_start_plans_no_truncate BEFORE TRUNCATE ON job.contract_start_plans
  FOR EACH STATEMENT EXECUTE FUNCTION job.forbid_mutation();
CREATE TRIGGER contract_progress_updates_append_only BEFORE UPDATE OR DELETE ON job.contract_progress_updates
  FOR EACH ROW EXECUTE FUNCTION job.forbid_mutation();
CREATE TRIGGER contract_progress_updates_no_truncate BEFORE TRUNCATE ON job.contract_progress_updates
  FOR EACH STATEMENT EXECUTE FUNCTION job.forbid_mutation();
CREATE TRIGGER contract_reminders_append_only BEFORE UPDATE OR DELETE ON job.contract_reminders
  FOR EACH ROW EXECUTE FUNCTION job.forbid_mutation();
CREATE TRIGGER contract_reminders_no_truncate BEFORE TRUNCATE ON job.contract_reminders
  FOR EACH STATEMENT EXECUTE FUNCTION job.forbid_mutation();

-- the hash chain takes the three new sources (plan Q8)
ALTER TABLE job.chain_events DROP CONSTRAINT chain_events_kind_check;
ALTER TABLE job.chain_events ADD CONSTRAINT chain_events_kind_check CHECK (kind IN ('nda_version','nda_accepted',
  'access','contract_version','contract_signature','contract_status','board_event','termination_note',
  'start_plan','progress_update','contract_reminder'));
