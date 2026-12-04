-- PE-2 Part A (ADR-065, D-23): Office document previews. An office preview names one Office file
-- of the sealed bundle; office-renderer converts it to a PDF (pages 1-25), pdf-renderer draws the
-- pages. The PDF in between is recorded by size and sha256 for the P1_RENDER receipt.
ALTER TABLE asset_previews DROP CONSTRAINT asset_previews_strategy_check;
ALTER TABLE asset_previews ADD CONSTRAINT asset_previews_strategy_check CHECK (strategy IN ('images','workflow','pdf','office'));
ALTER TABLE asset_previews
  ADD COLUMN intermediate_sha256 CHAR(64) CHECK (intermediate_sha256 ~ '^[0-9a-f]{64}$'),
  ADD COLUMN intermediate_size BIGINT CHECK (intermediate_size >= 0);
