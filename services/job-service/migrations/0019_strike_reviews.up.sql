-- Strike false positives (docs/planning/delivery-milestone 04 §2.3; D16, D16b). A moderator marks a file
-- that ClamAV called 'infected' as a false positive, with a reason; from then on it is no strike
-- (CountStrikes skips it), at once, and nobody is told. Append-only: a mark is never edited or undone.
-- Idempotent like 0015: the migration tests apply it to older schemas, which the current CountStrikes reads.
CREATE TABLE IF NOT EXISTS job.strike_reviews (
  id            UUID PRIMARY KEY,
  attachment_id UUID NOT NULL UNIQUE REFERENCES job.attachments (id),
  decision      TEXT NOT NULL CHECK (decision IN ('false_positive')),
  reason        TEXT NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 500),
  reviewer_id   UUID NOT NULL,
  at            TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_strike_reviews_reviewer ON job.strike_reviews (reviewer_id, at);

CREATE OR REPLACE TRIGGER strike_reviews_append_only BEFORE UPDATE OR DELETE ON job.strike_reviews
  FOR EACH ROW EXECUTE FUNCTION job.forbid_mutation();
CREATE OR REPLACE TRIGGER strike_reviews_no_truncate BEFORE TRUNCATE ON job.strike_reviews
  FOR EACH STATEMENT EXECUTE FUNCTION job.forbid_mutation();
