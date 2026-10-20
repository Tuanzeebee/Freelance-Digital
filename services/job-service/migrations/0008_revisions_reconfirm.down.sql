-- Refuse while any revision exists: it is the only record of what the applicants were told.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM job.job_revisions) THEN
    RAISE EXCEPTION 'refusing to roll back 0008_revisions_reconfirm: job revisions exist';
  END IF;
END $$;

DROP TABLE IF EXISTS job.job_revisions;
ALTER TABLE job.proposals DROP COLUMN IF EXISTS reconfirmed_at, DROP COLUMN IF EXISTS reconfirm_revision;
