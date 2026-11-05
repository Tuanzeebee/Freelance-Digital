-- Refuse while logos exist: the old CHECK cannot hold a 'logo' row, and dropping the columns would
-- make a pre-0014 build serve pending or rejected brief images to freelancers.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM job.attachments WHERE purpose = 'logo' OR reject_reason = 'inappropriate') THEN
    RAISE EXCEPTION 'refusing to roll back 0014_job_logo: logos exist (or images rejected as inappropriate)';
  END IF;
END $$;

DROP INDEX IF EXISTS job.idx_jobs_logo_id;
ALTER TABLE job.jobs DROP COLUMN IF EXISTS logo_id;
DROP INDEX IF EXISTS job.idx_attachments_moderation_pending;
ALTER TABLE job.attachments DROP COLUMN IF EXISTS moderation_requested_at, DROP COLUMN IF EXISTS moderation;
ALTER TABLE job.attachments DROP CONSTRAINT attachments_reject_reason_check,
  ADD CONSTRAINT attachments_reject_reason_check CHECK (reject_reason IN
    ('type_mismatch','archive','macro','active_content','infected','heuristic','size'));
ALTER TABLE job.attachments DROP CONSTRAINT attachments_purpose_check,
  ADD CONSTRAINT attachments_purpose_check CHECK (purpose IN ('brief','nda'));
