-- Refuse while confidential data exists: dropping visibility makes a pre-0003 build serve
-- every open nda job (details and files) to anyone, and dropping the tables destroys the
-- NDA evidence. Roll back only a database that never held an nda job.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM job.jobs WHERE visibility = 'nda')
     OR EXISTS (SELECT 1 FROM job.nda_acceptances)
     OR EXISTS (SELECT 1 FROM job.access_log) THEN
    RAISE EXCEPTION 'refusing to roll back 0003_confidential: confidential jobs or NDA evidence exist (would make nda jobs public and drop evidence)';
  END IF;
END $$;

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
