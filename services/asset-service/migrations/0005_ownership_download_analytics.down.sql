DROP VIEW asset_rows;
CREATE VIEW asset_rows AS
SELECT
    id, owner_id, content_hash, cid, title, status, version, parent_hash,
    size_bytes, file_count, created_at, updated_at, deleted_at,
    detection_verdict, detection_level, detection_report,
    tx_hash, onchain_asset_id, registered_at,
    seller_wallet, description, category, asset_type, tags, license,
    price_vnd, price_avax_wei::text AS price_avax_wei,
    sale_status, listed_at, status_reason, staging_key, original_key,
    dek_encrypted, preview, parent_asset_id, attestation
FROM assets;
DROP INDEX IF EXISTS idx_asset_download_audit_asset;
DROP INDEX IF EXISTS idx_assets_listed_popular;
ALTER TABLE assets DROP COLUMN popularity;
