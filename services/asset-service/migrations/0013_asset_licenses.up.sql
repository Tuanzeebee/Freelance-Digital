-- ADR-050: an asset offers up to three licenses, each with its own price.
-- Rows exist only once the seller set them (PATCH licenses); an asset without
-- rows still sells its single legacy license (assets.license + prices), so no
-- backfill. With rows, assets.price_vnd / price_avax_wei hold the lowest
-- ("from") price and assets.license the cheapest tier, written in the same
-- transaction. Sold slots are counted by escrow-service, which owns orders.
CREATE TABLE asset_licenses (
    asset_id             UUID          NOT NULL REFERENCES assets(id),
    tier                 TEXT          NOT NULL CHECK (tier IN ('personal','commercial','extended')),
    price_vnd            BIGINT        NOT NULL CHECK (price_vnd > 0),
    price_avax_wei       NUMERIC(78,0) NOT NULL CHECK (price_avax_wei > 0),
    -- extended only: 1 = exclusive, 2-10 = limited
    slots                SMALLINT      CHECK (slots BETWEEN 1 AND 10),
    attribution_required BOOLEAN       NOT NULL DEFAULT FALSE,
    -- exclusive only (D3): licenses granted outside Prova before, 'none' | 'some'
    prior_licenses       TEXT          CHECK (prior_licenses IN ('none','some')),
    prior_licenses_note  TEXT          CHECK (char_length(prior_licenses_note) <= 500),
    -- seller's rights warranty (D7.2), renewed on every edit
    warranty_at          TIMESTAMPTZ   NOT NULL,
    PRIMARY KEY (asset_id, tier),
    CONSTRAINT asset_licenses_slots_extended_only CHECK ((tier = 'extended') = (slots IS NOT NULL)),
    CONSTRAINT asset_licenses_attribution_commercial_only CHECK (tier = 'commercial' OR NOT attribution_required),
    CONSTRAINT asset_licenses_prior_exclusive_only CHECK (
        (slots IS NOT DISTINCT FROM 1) = (prior_licenses IS NOT NULL)),
    -- a note exactly when some prior licenses were declared
    CONSTRAINT asset_licenses_prior_note CHECK (
        (prior_licenses IS DISTINCT FROM 'some' AND prior_licenses_note IS NULL)
        OR (prior_licenses IS NOT DISTINCT FROM 'some' AND COALESCE(prior_licenses_note, '') <> ''))
);

-- Same view as 0008 plus licenses (appended: CREATE OR REPLACE keeps column order).
CREATE OR REPLACE VIEW asset_rows AS
SELECT
    id, owner_id, content_hash, cid, title, status, version, parent_hash,
    size_bytes, file_count, created_at, updated_at, deleted_at,
    detection_verdict, detection_level, detection_report,
    tx_hash, onchain_asset_id, registered_at,
    seller_wallet, description, category, asset_type, tags, license,
    price_vnd, price_avax_wei::text AS price_avax_wei,
    sale_status, listed_at, status_reason, staging_key, original_key,
    dek_encrypted, preview, parent_asset_id, attestation, popularity, images,
    (SELECT COALESCE(jsonb_agg(jsonb_build_object(
                'tier', l.tier, 'price_vnd', l.price_vnd, 'price_avax_wei', l.price_avax_wei::text,
                'slots', l.slots, 'attribution_required', l.attribution_required,
                'prior_licenses', l.prior_licenses, 'prior_licenses_note', l.prior_licenses_note,
                'warranty_at', l.warranty_at)
            ORDER BY array_position(ARRAY['personal','commercial','extended'], l.tier)), '[]'::jsonb)
     FROM asset_licenses l WHERE l.asset_id = assets.id)::jsonb AS licenses
FROM assets;

-- ADR-047 + ADR-050: a cart line remembers which license the buyer picked.
ALTER TABLE cart_items ADD COLUMN license TEXT;
UPDATE cart_items c SET license = a.license FROM assets a WHERE a.id = c.asset_id;
ALTER TABLE cart_items ALTER COLUMN license SET NOT NULL,
    ADD CONSTRAINT cart_items_license CHECK (license IN ('personal','commercial','extended'));
