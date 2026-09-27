-- Module 03 v2 Phase 6: popularity for the "popular" sort, audit lookups.
-- popularity = 30-day weighted activity, recomputed by asset-worker's rollup.
ALTER TABLE assets ADD COLUMN popularity BIGINT NOT NULL DEFAULT 0;

CREATE INDEX idx_assets_listed_popular ON assets(popularity DESC, id DESC)
    WHERE sale_status = 'LISTED' AND deleted_at IS NULL;
CREATE INDEX idx_asset_download_audit_asset ON asset_download_audit(asset_id, created_at);

CREATE OR REPLACE VIEW asset_rows AS
SELECT
    id, owner_id, content_hash, cid, title, status, version, parent_hash,
    size_bytes, file_count, created_at, updated_at, deleted_at,
    detection_verdict, detection_level, detection_report,
    tx_hash, onchain_asset_id, registered_at,
    seller_wallet, description, category, asset_type, tags, license,
    price_vnd, price_avax_wei::text AS price_avax_wei,
    sale_status, listed_at, status_reason, staging_key, original_key,
    dek_encrypted, preview, parent_asset_id, attestation, popularity
FROM assets;
