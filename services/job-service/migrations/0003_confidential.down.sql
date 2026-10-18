DROP TABLE IF EXISTS job.access_log;
DROP TABLE IF EXISTS job.nda_acceptances;
DROP FUNCTION IF EXISTS job.forbid_mutation();
ALTER TABLE job.jobs
  DROP COLUMN IF EXISTS nda_hash,
  DROP COLUMN IF EXISTS nda_template,
  DROP COLUMN IF EXISTS nda_extra_terms,
  DROP COLUMN IF EXISTS nda_penalty_vnd,
  DROP COLUMN IF EXISTS summary,
  DROP COLUMN IF EXISTS visibility;
