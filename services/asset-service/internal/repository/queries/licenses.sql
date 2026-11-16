-- ADR-050: an owner edit replaces the whole license set (read back via asset_rows.licenses).

-- name: DeleteAssetLicenses :exec
DELETE FROM asset_licenses WHERE asset_id = @asset_id;

-- name: InsertAssetLicense :exec
INSERT INTO asset_licenses (asset_id, tier, price_vnd, price_avax_wei, slots, attribution_required,
                            prior_licenses, prior_licenses_note, warranty_at)
VALUES (@asset_id, @tier, @price_vnd, CAST(@price_avax_wei::text AS numeric), sqlc.narg('slots'),
        @attribution_required, sqlc.narg('prior_licenses'), sqlc.narg('prior_licenses_note'), @warranty_at);
