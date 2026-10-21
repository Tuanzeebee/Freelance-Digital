-- Wave 1 part B (spec 2026-10-20-dot1 §3, D12/D13). Every edit of an open job that changes a tracked
-- field is a revision: the fields as [old, new] and whether it asks the applicants to reconfirm. It is
-- the record of what they were told, so it is append-only like nda_versions. A proposal waiting for
-- its freelancer to reconfirm names the revision to confirm (NULL: nothing pending).
CREATE TABLE job.job_revisions (
  job_id     UUID NOT NULL REFERENCES job.jobs(id),
  revision   INT NOT NULL CHECK (revision >= 1),
  changed    JSONB NOT NULL CHECK (jsonb_typeof(changed) = 'object'),
  important  BOOLEAN NOT NULL,
  created_by UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (job_id, revision)
);
CREATE TRIGGER job_revisions_append_only BEFORE UPDATE OR DELETE ON job.job_revisions
  FOR EACH ROW EXECUTE FUNCTION job.forbid_mutation();
CREATE TRIGGER job_revisions_no_truncate BEFORE TRUNCATE ON job.job_revisions
  FOR EACH STATEMENT EXECUTE FUNCTION job.forbid_mutation();

ALTER TABLE job.proposals
  ADD COLUMN reconfirm_revision INT CHECK (reconfirm_revision >= 1),
  ADD COLUMN reconfirmed_at TIMESTAMPTZ;
