DROP VIEW IF EXISTS asset_rows;
DROP TABLE IF EXISTS asset_stats_daily;
DROP TABLE IF EXISTS asset_download_audit;
DROP TABLE IF EXISTS entitlements;
DROP TABLE IF EXISTS processed_events;
DROP TABLE IF EXISTS asset_outbox;
DROP TABLE IF EXISTS upload_sessions;
DROP TABLE IF EXISTS asset_categories;
DROP TABLE IF EXISTS asset_status_history;

DROP INDEX IF EXISTS idx_assets_parent;
DROP INDEX IF EXISTS idx_assets_tags;
DROP INDEX IF EXISTS idx_assets_owner_created;
DROP INDEX IF EXISTS idx_assets_listed;

ALTER TABLE assets
    DROP CONSTRAINT IF EXISTS assets_listed_requires_registered,
    DROP COLUMN IF EXISTS attestation,
    DROP COLUMN IF EXISTS parent_asset_id,
    DROP COLUMN IF EXISTS preview,
    DROP COLUMN IF EXISTS dek_encrypted,
    DROP COLUMN IF EXISTS original_key,
    DROP COLUMN IF EXISTS staging_key,
    DROP COLUMN IF EXISTS status_reason,
    DROP COLUMN IF EXISTS listed_at,
    DROP COLUMN IF EXISTS sale_status,
    DROP COLUMN IF EXISTS price_avax_wei,
    DROP COLUMN IF EXISTS price_vnd,
    DROP COLUMN IF EXISTS license,
    DROP COLUMN IF EXISTS tags,
    DROP COLUMN IF EXISTS asset_type,
    DROP COLUMN IF EXISTS category,
    DROP COLUMN IF EXISTS description,
    DROP COLUMN IF EXISTS seller_wallet;

-- Rows in v2-only states cannot be represented by the v1 CHECK: fail loudly
-- rather than silently rewriting them.
ALTER TABLE assets DROP CONSTRAINT IF EXISTS assets_status_check;
ALTER TABLE assets ADD CONSTRAINT assets_status_check CHECK (status IN (
    'PENDING','DETECTING','PASSED','REJECTED','HOLD','REGISTERING','REGISTERED','FAILED'));

ALTER TABLE assets ALTER COLUMN content_hash SET NOT NULL;
