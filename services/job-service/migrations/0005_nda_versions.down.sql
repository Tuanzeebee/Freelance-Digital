-- Refuse while anything only 0005 can represent exists: a later NDA version, an NDA
-- confirmed through 0005, a template- or file-mode NDA, an NDA file, or an NDA download
-- in the log. Dropping them would leave signatures pointing at texts nobody can render
-- and destroy evidence. A database that only has backfilled P0 versions rolls back.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM job.nda_versions WHERE version > 1 OR confirmation <> 'backfill_p0')
     OR EXISTS (SELECT 1 FROM job.jobs WHERE nda_mode IS NOT NULL)
     OR EXISTS (SELECT 1 FROM job.attachments WHERE purpose = 'nda')
     OR EXISTS (SELECT 1 FROM job.access_log WHERE action = 'download_nda') THEN
    RAISE EXCEPTION 'refusing to roll back 0005_nda_versions: NDA versions, files or NDA downloads exist';
  END IF;
END $$;

ALTER TABLE job.access_log
  DROP CONSTRAINT access_log_action_check,
  ADD CONSTRAINT access_log_action_check CHECK (action IN ('view_details','download','download_delivery'));
ALTER TABLE job.nda_acceptances DROP CONSTRAINT IF EXISTS nda_acceptances_version_fk;
DROP TABLE IF EXISTS job.nda_versions;
ALTER TABLE job.attachments DROP COLUMN IF EXISTS purpose;
DROP INDEX IF EXISTS job.idx_jobs_nda_file;
ALTER TABLE job.jobs
  DROP COLUMN IF EXISTS nda_file_id,
  DROP COLUMN IF EXISTS nda_articles,
  DROP COLUMN IF EXISTS nda_mode;
