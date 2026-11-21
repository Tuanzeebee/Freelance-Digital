DROP INDEX IF EXISTS job.uq_jobs_source_generation;
ALTER TABLE job.jobs DROP COLUMN IF EXISTS source_generation_id;
