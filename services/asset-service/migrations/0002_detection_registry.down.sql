ALTER TABLE assets
    DROP COLUMN IF EXISTS detection_verdict,
    DROP COLUMN IF EXISTS detection_level,
    DROP COLUMN IF EXISTS detection_report,
    DROP COLUMN IF EXISTS tx_hash,
    DROP COLUMN IF EXISTS onchain_asset_id,
    DROP COLUMN IF EXISTS registered_at;
