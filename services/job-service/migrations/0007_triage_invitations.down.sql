-- Workflow state only (no evidence lives here), so rolling back simply drops it.
DROP TABLE IF EXISTS job.invitations;
ALTER TABLE job.proposals DROP COLUMN IF EXISTS client_status_at, DROP COLUMN IF EXISTS client_status;
