-- ADR-036: read-only views for Prova Admin. The schema and role are shared
-- (created by user-service 0017); this file only owns its own views and never
-- exposes secrets, confidential job content or private contact data (D4).
CREATE SCHEMA IF NOT EXISTS admin_read;

CREATE OR REPLACE VIEW admin_read.cases AS
SELECT id, case_no, kind, status, category, order_id, asset_id, opener_id, buyer_id, seller_id,
       currency, amount, assigned_to, sla_due_at, created_at, updated_at
  FROM dispute.cases;

-- reporter_id is kept on purpose: staff handling a report need to know who
-- filed it, only admins read this view and every query is audited (D4). The
-- reporter's email and IP never leave dispute-service.
CREATE OR REPLACE VIEW admin_read.violation_reports AS
SELECT id, case_id, asset_id, reporter_id, claim_type, is_rights_holder,
       (email_verified_at IS NOT NULL) AS email_verified, created_at
  FROM dispute.violation_reports;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'admin_reader') THEN
    GRANT SELECT ON admin_read.cases, admin_read.violation_reports TO admin_reader;
  END IF;
END $$;
