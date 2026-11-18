-- ADR-050: an owner edit replaces the whole license set (read back via asset_rows.licenses).

-- name: DeleteAssetLicenses :exec
DELETE FROM asset_licenses WHERE asset_id = @asset_id;

-- name: InsertAssetLicense :exec
INSERT INTO asset_licenses (asset_id, tier, price_vnd, price_avax_wei, slots, attribution_required,
                            prior_licenses, prior_licenses_note, warranty_at)
VALUES (@asset_id, @tier, @price_vnd, CAST(NULLIF(@price_avax_wei::text, '') AS numeric), sqlc.narg('slots'),
        @attribution_required, sqlc.narg('prior_licenses'), sqlc.narg('prior_licenses_note'), @warranty_at);

-- ADR-050 D5: licenses granted on payment.completed.

-- name: InsertIssuedLicense :execrows
-- One per order: a redelivered payment.completed is a no-op.
INSERT INTO issued_licenses (code, order_id, asset_id, asset_version, content_hash, buyer_id, seller_id, tier,
                             slots, project_name, attribution_required, terms_version, terms_accepted_at,
                             prior_on_prova, prior_declared, prior_note)
VALUES (@code, @order_id, @asset_id, @asset_version, sqlc.narg('content_hash'), @buyer_id, @seller_id, @tier,
        sqlc.narg('slots'), sqlc.narg('project_name'), @attribution_required, sqlc.narg('terms_version'),
        sqlc.narg('terms_accepted_at'), sqlc.narg('prior_on_prova'), sqlc.narg('prior_declared'), sqlc.narg('prior_note'))
ON CONFLICT (order_id) DO NOTHING;

-- name: PriorOnProva :one
-- Active rights on the asset other than order @except_order_id, by tier;
-- "legacy" = entitlements granted before ADR-050 (no license row).
SELECT jsonb_build_object(
    'personal',   count(*) FILTER (WHERE l.tier = 'personal'),
    'commercial', count(*) FILTER (WHERE l.tier = 'commercial'),
    'extended',   count(*) FILTER (WHERE l.tier = 'extended'),
    'legacy',     count(*) FILTER (WHERE l.code IS NULL))::jsonb AS counts
FROM entitlements e
LEFT JOIN issued_licenses l ON l.order_id = e.order_id
WHERE e.asset_id = @asset_id AND e.revoked_at IS NULL AND e.order_id <> @except_order_id;

-- name: PauseIfListed :execrows
-- An exclusive sale takes the asset off sale (ADR-050 D3).
UPDATE assets SET sale_status = 'PAUSED', updated_at = NOW()
WHERE id = @id AND sale_status = 'LISTED' AND deleted_at IS NULL;

-- name: RevokeIssuedLicense :exec
UPDATE issued_licenses SET revoked_at = NOW() WHERE order_id = @order_id AND revoked_at IS NULL;

-- name: IssuedSummary :one
-- What sold Extended licenses promise (ADR-050 D3): their count, the fewest
-- slots any buyer was told, and whether one was exclusive.
SELECT count(*)::int AS extended_sold,
       coalesce(min(slots), 0)::int AS min_slots,
       coalesce(bool_or(slots = 1), false)::bool AS exclusive_sold
FROM issued_licenses
WHERE asset_id = @asset_id AND tier = 'extended' AND revoked_at IS NULL;

-- name: OwnsLicense :one
-- The buyer already holds this license of the asset; a pre-ADR-050
-- entitlement counts as the asset's (cheapest) license.
SELECT EXISTS (
    SELECT 1 FROM entitlements e
    JOIN assets a ON a.id = e.asset_id
    LEFT JOIN issued_licenses l ON l.order_id = e.order_id
    WHERE e.asset_id = @asset_id AND e.account_id = @account_id AND e.revoked_at IS NULL
      AND coalesce(l.tier, a.license) = @tier);

-- name: ListIssuedLicenses :many
-- The caller's licenses as buyer or seller, newest first.
SELECT l.code, l.order_id, l.asset_id, l.asset_version, l.content_hash, l.buyer_id, l.seller_id, l.tier, l.slots,
       l.project_name, l.attribution_required, l.terms_version, l.terms_accepted_at, l.prior_on_prova,
       l.prior_declared, l.prior_note, l.issued_at, l.revoked_at,
       coalesce(a.title, '') AS asset_title, a.onchain_asset_id, a.tx_hash
FROM issued_licenses l
JOIN assets a ON a.id = l.asset_id
WHERE (@as_seller::bool AND l.seller_id = @account_id) OR (NOT @as_seller::bool AND l.buyer_id = @account_id)
ORDER BY l.issued_at DESC, l.code
LIMIT 200;

-- name: GetIssuedLicense :one
SELECT l.code, l.order_id, l.asset_id, l.asset_version, l.content_hash, l.buyer_id, l.seller_id, l.tier, l.slots,
       l.project_name, l.attribution_required, l.terms_version, l.terms_accepted_at, l.prior_on_prova,
       l.prior_declared, l.prior_note, l.issued_at, l.revoked_at,
       coalesce(a.title, '') AS asset_title, a.onchain_asset_id, a.tx_hash
FROM issued_licenses l
JOIN assets a ON a.id = l.asset_id
WHERE l.code = @code;
