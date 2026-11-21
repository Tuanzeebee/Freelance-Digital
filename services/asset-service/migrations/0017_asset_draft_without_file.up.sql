-- ADR-060 §9.3: an asset DRAFT made over MCP from one Prova AI generation, without a file. The
-- upload session opens later (POST /assets/:id/upload-session); file columns were already nullable.
ALTER TABLE assets ADD COLUMN IF NOT EXISTS source_generation_id UUID NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_assets_source_generation ON assets (source_generation_id)
    WHERE source_generation_id IS NOT NULL;
