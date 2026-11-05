-- The work days the client estimated in the wizard (ADR-013: AI budget = day rate x work days).
-- Stored so editing a job shows the client's own number again instead of the AI median.
-- IF NOT EXISTS: migration tests add this column to older schemas, then run the rest.
ALTER TABLE job.jobs ADD COLUMN IF NOT EXISTS effort_days INT CHECK (effort_days BETWEEN 1 AND 365);
