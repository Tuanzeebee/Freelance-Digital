-- name: ListCart :many
-- Soft-deleted assets stay in the list so the buyer sees why they cannot buy.
SELECT sqlc.embed(asset_rows), c.added_at, c.license AS cart_license,
       EXISTS (SELECT 1 FROM asset_freezes f WHERE f.asset_id = c.asset_id) AS frozen,
       -- ADR-050: owning the picked license again adds nothing; Commercial is bought per end product.
       (c.license <> 'commercial' AND EXISTS (SELECT 1 FROM entitlements e
               LEFT JOIN issued_licenses l ON l.order_id = e.order_id
               WHERE e.asset_id = c.asset_id AND e.account_id = c.buyer_id AND e.revoked_at IS NULL
                 AND coalesce(l.tier, asset_rows.license) = c.license))::bool AS owned
FROM cart_items c
JOIN asset_rows ON asset_rows.id = c.asset_id
WHERE c.buyer_id = @buyer_id
ORDER BY c.added_at DESC, c.asset_id;

-- name: AddCartItem :execrows
-- 0 rows: already in the cart with this license, or the cart is full. An item
-- already in the cart switches to the new license (ADR-050) even when full.
-- ponytail: count-then-insert is not serialized; two parallel adds can pass the
-- limit by one. Take pg_advisory_xact_lock(buyer) first if that ever matters.
INSERT INTO cart_items (buyer_id, asset_id, license)
SELECT @buyer_id, @asset_id, @license
WHERE (SELECT count(*) FROM cart_items WHERE buyer_id = @buyer_id) < @max_items::int
   OR EXISTS (SELECT 1 FROM cart_items WHERE buyer_id = @buyer_id AND asset_id = @asset_id)
ON CONFLICT (buyer_id, asset_id) DO UPDATE SET license = EXCLUDED.license
WHERE cart_items.license <> EXCLUDED.license;

-- name: CartItemExists :one
SELECT EXISTS (SELECT 1 FROM cart_items WHERE buyer_id = @buyer_id AND asset_id = @asset_id);

-- name: RemoveCartItem :exec
DELETE FROM cart_items WHERE buyer_id = @buyer_id AND asset_id = @asset_id;

-- name: ClearCart :exec
DELETE FROM cart_items WHERE buyer_id = @buyer_id;
