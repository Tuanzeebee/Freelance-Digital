-- ADR-060 §9.3: a draft made over MCP from one Prova AI generation; one draft per generation.
ALTER TABLE job.jobs ADD COLUMN IF NOT EXISTS source_generation_id UUID NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_jobs_source_generation ON job.jobs (source_generation_id)
    WHERE source_generation_id IS NOT NULL;
