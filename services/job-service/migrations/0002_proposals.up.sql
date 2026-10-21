CREATE TABLE job.proposals (
  id UUID PRIMARY KEY,
  job_id UUID NOT NULL REFERENCES job.jobs(id),
  freelancer_id UUID NOT NULL,
  price_vnd BIGINT NOT NULL CHECK (price_vnd BETWEEN 100000 AND 2000000000),
  days INT NOT NULL CHECK (days BETWEEN 1 AND 365),
  cover_letter TEXT NOT NULL,
  flags TEXT[] NOT NULL DEFAULT '{}',
  status TEXT NOT NULL CHECK (status IN ('submitted','withdrawn')),
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  withdrawn_at TIMESTAMPTZ
);
-- one live application per freelancer and job; a withdrawn row frees the slot (the usecase relies on this violation)
CREATE UNIQUE INDEX uq_proposals_active ON job.proposals (job_id, freelancer_id) WHERE status = 'submitted';
CREATE INDEX idx_proposals_job ON job.proposals (job_id, created_at DESC);
CREATE INDEX idx_proposals_freelancer ON job.proposals (freelancer_id, created_at DESC);
