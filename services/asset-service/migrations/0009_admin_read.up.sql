-- ADR-036: read-only views for Prova Admin. The schema and role are shared
-- (created by user-service 0017); this file only owns its own views and never
-- exposes secrets, confidential job content or private contact data (D4).
CREATE SCHEMA IF NOT EXISTS admin_read;

CREATE OR REPLACE VIEW admin_read.assets AS
SELECT id, owner_id, title, category, asset_type, status, sale_status, price_vnd, license,
       detection_verdict, size_bytes, popularity, listed_at, created_at, deleted_at
  FROM assets;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'admin_reader') THEN
    GRANT SELECT ON admin_read.assets TO admin_reader;
  END IF;
END $$;
