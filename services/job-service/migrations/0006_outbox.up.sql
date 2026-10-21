-- Transactional outbox (same shape as dispute.outbox). A usecase writes the row in the same
-- transaction as the business change; the relay in this process publishes it after commit.
-- seq keeps insert order; the relay takes unpublished rows with FOR UPDATE SKIP LOCKED.
CREATE TABLE job.outbox (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  seq          BIGSERIAL NOT NULL,
  exchange     TEXT NOT NULL,
  routing_key  TEXT NOT NULL,
  payload      JSONB NOT NULL,
  attempts     INT NOT NULL DEFAULT 0,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  published_at TIMESTAMPTZ
);
CREATE INDEX idx_job_outbox_pending ON job.outbox (seq) WHERE published_at IS NULL;
