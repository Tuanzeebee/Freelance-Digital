-- Refused while a site preview exists: its rows would no longer fit the schema. Rollback is
-- PREVIEW_SITE_ENABLED=false, not this file.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM asset_previews WHERE strategy = 'site') THEN
    RAISE EXCEPTION 'asset_previews holds site previews: turn PREVIEW_SITE_ENABLED off instead, or delete them by hand first';
  END IF;
END $$;
DROP INDEX IF EXISTS idx_preview_views_account;
ALTER TABLE preview_views DROP COLUMN outcome;
ALTER TABLE asset_previews DROP CONSTRAINT asset_previews_site_consent;
ALTER TABLE asset_previews DROP COLUMN publication, DROP COLUMN consent_at, DROP COLUMN consent_version, DROP COLUMN site_root;
ALTER TABLE asset_previews DROP CONSTRAINT asset_previews_strategy_check;
ALTER TABLE asset_previews ADD CONSTRAINT asset_previews_strategy_check CHECK (strategy IN ('images','workflow','pdf','office'));
