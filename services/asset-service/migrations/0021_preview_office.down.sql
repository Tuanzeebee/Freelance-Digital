-- Refused while an office preview exists: its rows (and their P1_RENDER receipts) would no longer
-- fit the schema. Rollback is PREVIEW_OFFICE_ENABLED=false, not this file.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM asset_previews WHERE strategy = 'office') THEN
    RAISE EXCEPTION 'asset_previews holds office previews: turn PREVIEW_OFFICE_ENABLED off instead, or delete them by hand first';
  END IF;
END $$;
ALTER TABLE asset_previews DROP COLUMN intermediate_size, DROP COLUMN intermediate_sha256;
ALTER TABLE asset_previews DROP CONSTRAINT asset_previews_strategy_check;
ALTER TABLE asset_previews ADD CONSTRAINT asset_previews_strategy_check CHECK (strategy IN ('images','workflow','pdf'));
