-- Refused while a pdf preview exists: its rows (and their P1_RENDER receipts) would no longer fit
-- the schema. Rollback is PREVIEW_PDF_ENABLED=false, not this file.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM asset_previews WHERE strategy = 'pdf') THEN
    RAISE EXCEPTION 'asset_previews holds pdf previews: turn PREVIEW_PDF_ENABLED off instead, or delete them by hand first';
  END IF;
END $$;
ALTER TABLE asset_previews DROP COLUMN renderer_build;
ALTER TABLE asset_previews DROP CONSTRAINT asset_previews_strategy_check;
ALTER TABLE asset_previews ADD CONSTRAINT asset_previews_strategy_check CHECK (strategy IN ('images','workflow'));
