-- ADR-036: read-only views for Prova Admin. The schema and role are shared
-- (created by user-service 0017); this file only owns its own views and never
-- exposes secrets, confidential job content or private contact data (D4).
CREATE SCHEMA IF NOT EXISTS admin_read;

-- title is NULL unless the job is public (ADR-012, ADR-036 D4).
CREATE OR REPLACE VIEW admin_read.jobs AS
SELECT id, client_id, status,
       CASE WHEN visibility = 'public' THEN title END AS title,
       category, project_type, level, visibility, budget_type, budget_min_vnd, budget_max_vnd,
       duration_days, deadline, (flagged_at IS NOT NULL) AS flagged, close_reason,
       published_at, closed_at, created_at, deleted_at
  FROM job.jobs;

CREATE OR REPLACE VIEW admin_read.proposals AS
SELECT id, job_id, freelancer_id, price_vnd, days, status, client_status, created_at, withdrawn_at
  FROM job.proposals;

CREATE OR REPLACE VIEW admin_read.contracts AS
SELECT id, job_id, client_id, freelancer_id, status, rights_kind, sent_at, signed_at, closed_at, created_at
  FROM job.contracts;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'admin_reader') THEN
    GRANT SELECT ON admin_read.jobs, admin_read.proposals, admin_read.contracts TO admin_reader;
  END IF;
END $$;
