-- ADR-036: read-only data for Prova Admin. Every service publishes views of
-- its own tables in the shared schema admin_read and grants them to
-- admin_reader; the admin query engine (this service) reads only admin_read,
-- under SET LOCAL ROLE admin_reader. Views never carry secrets or private
-- KYC data (ADR-036 D4).
CREATE SCHEMA IF NOT EXISTS admin_read;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'admin_reader') THEN
    CREATE ROLE admin_reader NOLOGIN;
  END IF;
END $$;
GRANT admin_reader TO CURRENT_USER;
GRANT USAGE ON SCHEMA admin_read TO admin_reader;

-- is_banned follows the lazy expiry rule of accountIsBanned (ADR-036 D11).
CREATE OR REPLACE VIEW admin_read.users AS
SELECT a.id,
       a.username,
       a.email,
       a.display_name,
       a.status,
       (a.is_banned AND (a.ban_until IS NULL OR a.ban_until > now())) AS is_banned,
       a.ban_reason,
       a.ban_until,
       ARRAY(SELECT r.code::text
               FROM account_roles ar JOIN roles r ON r.id = ar.role_id
              WHERE ar.account_id = a.id AND ar.is_active
              ORDER BY r.code) AS roles,
       p.kyc_status,
       p.country,
       p.rating_avg,
       p.rating_count,
       a.created_at,
       a.last_login_at,
       a.last_seen_at,
       a.onboarding_completed_at,
       a.deleted_at
  FROM accounts a
  LEFT JOIN profiles p ON p.id = a.id;

CREATE OR REPLACE VIEW admin_read.user_roles AS
SELECT ar.account_id::text || ':' || r.code AS id, -- unique tie-break key: one row per account and role
       ar.account_id,
       r.code::text AS role,
       ar.assigned_at
  FROM account_roles ar JOIN roles r ON r.id = ar.role_id
 WHERE ar.is_active;

CREATE OR REPLACE VIEW admin_read.kyc_submissions AS
SELECT id, profile_id, doc_type, status, reject_code, submitted_at, reviewed_at, reviewed_by
  FROM kyc_submissions;

-- Every view already in the schema, ours and those of services migrated before
-- this one (no role existed then, so their own GRANT was skipped). Views made
-- later grant themselves.
GRANT SELECT ON ALL TABLES IN SCHEMA admin_read TO admin_reader;

-- Shared admin dashboards; version guards against two admins overwriting
-- each other (ADR-036 D10).
CREATE TABLE IF NOT EXISTS admin_dashboards (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name       VARCHAR(100) NOT NULL,
    widgets    JSONB NOT NULL DEFAULT '[]',
    version    INTEGER NOT NULL DEFAULT 1,
    created_by UUID NOT NULL REFERENCES accounts(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_admin_dashboards_created_by ON admin_dashboards(created_by);
