-- ADR-058: the stored AI matching result of a job, one row per job (the latest only).
-- input_hash is the ranker input of the latest requested run; result_hash the input that produced
-- matches (NULL before the first result). A result for another input_hash is dropped.
CREATE TABLE job.job_matches (
    job_id           UUID PRIMARY KEY REFERENCES job.jobs(id),
    input_hash       TEXT NOT NULL,
    result_hash      TEXT,
    status           TEXT NOT NULL CHECK (status IN ('pending', 'ready', 'failed')),
    retrieval_method TEXT,
    matches          JSONB NOT NULL DEFAULT '[]',
    error            TEXT,
    requested_at     TIMESTAMPTZ NOT NULL,
    matched_at       TIMESTAMPTZ
);
