-- Wave 1 (spec 2026-10-20-dot1 §3). client_status is the owner's own triage of a proposal; the
-- freelancer is only ever told about 'rejected' (D4). Invitations ask a freelancer to apply (D7):
-- one per (job, freelancer); the status follows invited → viewed → applied, or → declined.
ALTER TABLE job.proposals
  ADD COLUMN client_status TEXT NOT NULL DEFAULT 'new' CHECK (client_status IN ('new','viewed','shortlisted','rejected')),
  ADD COLUMN client_status_at TIMESTAMPTZ;

CREATE TABLE job.invitations (
  id            UUID PRIMARY KEY,
  job_id        UUID NOT NULL REFERENCES job.jobs(id),
  freelancer_id UUID NOT NULL,
  invited_by    UUID NOT NULL,
  message       TEXT NOT NULL DEFAULT '',
  status        TEXT NOT NULL CHECK (status IN ('invited','viewed','applied','declined')),
  created_at    TIMESTAMPTZ NOT NULL,
  updated_at    TIMESTAMPTZ NOT NULL,
  UNIQUE (job_id, freelancer_id)
);
CREATE INDEX idx_invitations_freelancer ON job.invitations (freelancer_id, created_at DESC);
CREATE INDEX idx_invitations_job_created ON job.invitations (job_id, created_at);
