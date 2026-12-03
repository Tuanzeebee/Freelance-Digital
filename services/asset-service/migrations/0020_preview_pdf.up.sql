-- PE-1 Part D (ADR-064, D-18): PDF previews. A pdf preview names one .pdf member of the sealed
-- bundle; its pages are rendered by the isolated pdf-renderer, whose build is recorded for the
-- P1_RENDER receipt.
ALTER TABLE asset_previews DROP CONSTRAINT asset_previews_strategy_check;
ALTER TABLE asset_previews ADD CONSTRAINT asset_previews_strategy_check CHECK (strategy IN ('images','workflow','pdf'));
ALTER TABLE asset_previews ADD COLUMN renderer_build TEXT NOT NULL DEFAULT '' CHECK (char_length(renderer_build) <= 200);
