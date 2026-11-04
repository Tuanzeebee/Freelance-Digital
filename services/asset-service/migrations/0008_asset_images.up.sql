-- ADR-035 D4: preview images of an asset, ordered, the first approved one is
-- the public cover: [{id, w, h, status, requested_at}], status pending →
-- approved | rejected (NSFW moderation, D10). Bytes live in bucket asset-media.
ALTER TABLE assets ADD COLUMN images JSONB NOT NULL DEFAULT '[]';

-- Same view as 0005 plus images (appended: CREATE OR REPLACE keeps column order).
CREATE OR REPLACE VIEW asset_rows AS
SELECT
    id, owner_id, content_hash, cid, title, status, version, parent_hash,
    size_bytes, file_count, created_at, updated_at, deleted_at,
    detection_verdict, detection_level, detection_report,
    tx_hash, onchain_asset_id, registered_at,
    seller_wallet, description, category, asset_type, tags, license,
    price_vnd, price_avax_wei::text AS price_avax_wei,
    sale_status, listed_at, status_reason, staging_key, original_key,
    dek_encrypted, preview, parent_asset_id, attestation, popularity, images
FROM assets;
