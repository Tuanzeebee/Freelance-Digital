-- name: ListCart :many
-- Soft-deleted assets stay in the list so the buyer sees why they cannot buy.
SELECT sqlc.embed(asset_rows), c.added_at,
       EXISTS (SELECT 1 FROM asset_freezes f WHERE f.asset_id = c.asset_id) AS frozen,
       EXISTS (SELECT 1 FROM entitlements e
               WHERE e.asset_id = c.asset_id AND e.account_id = c.buyer_id AND e.revoked_at IS NULL) AS owned
FROM cart_items c
JOIN asset_rows ON asset_rows.id = c.asset_id
WHERE c.buyer_id = @buyer_id
ORDER BY c.added_at DESC, c.asset_id;

-- name: AddCartItem :execrows
-- 0 rows: already in the cart, or the cart is full.
-- ponytail: count-then-insert is not serialized; two parallel adds can pass the
-- limit by one. Take pg_advisory_xact_lock(buyer) first if that ever matters.
INSERT INTO cart_items (buyer_id, asset_id)
SELECT @buyer_id, @asset_id
WHERE (SELECT count(*) FROM cart_items WHERE buyer_id = @buyer_id) < @max_items::int
ON CONFLICT (buyer_id, asset_id) DO NOTHING;

-- name: CartItemExists :one
SELECT EXISTS (SELECT 1 FROM cart_items WHERE buyer_id = @buyer_id AND asset_id = @asset_id);

-- name: RemoveCartItem :exec
DELETE FROM cart_items WHERE buyer_id = @buyer_id AND asset_id = @asset_id;

-- name: ClearCart :exec
DELETE FROM cart_items WHERE buyer_id = @buyer_id;
