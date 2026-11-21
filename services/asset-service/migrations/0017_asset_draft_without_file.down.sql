DROP INDEX IF EXISTS uq_assets_source_generation;
ALTER TABLE assets DROP COLUMN IF EXISTS source_generation_id;
