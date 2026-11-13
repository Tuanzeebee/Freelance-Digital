-- name: GrantEntitlement :execrows
-- One row per order: a redelivered payment.completed is a no-op.
INSERT INTO entitlements (asset_id, account_id, order_id, asset_version)
VALUES (@asset_id, @account_id, @order_id, @asset_version)
ON CONFLICT (order_id) DO NOTHING;

-- name: AddSale :exec
INSERT INTO asset_stats_daily (asset_id, day, sales, revenue_vnd, revenue_wei)
VALUES (@asset_id, @day, 1, @revenue_vnd, CAST(@revenue_wei::text AS numeric))
ON CONFLICT (asset_id, day) DO UPDATE SET
    sales       = asset_stats_daily.sales + 1,
    revenue_vnd = asset_stats_daily.revenue_vnd + EXCLUDED.revenue_vnd,
    revenue_wei = asset_stats_daily.revenue_wei + EXCLUDED.revenue_wei;

-- name: HasEntitlement :one
SELECT EXISTS (SELECT 1 FROM entitlements WHERE asset_id = @asset_id AND account_id = @account_id AND revoked_at IS NULL);

-- name: RevokeEntitlement :execrows
-- A redelivered escrow.refunded is a no-op.
UPDATE entitlements SET revoked_at = NOW() WHERE order_id = @order_id AND revoked_at IS NULL;

-- name: InsertDownloadAudit :exec
INSERT INTO asset_download_audit (asset_id, account_id, reason, ip)
VALUES (@asset_id, @account_id, @reason, sqlc.narg('ip')::inet);

-- name: UpsertTrafficStats :exec
-- Absolute counters from the Redis snapshot: re-running the rollup is safe.
INSERT INTO asset_stats_daily (asset_id, day, views, unique_viewers, preview_clicks, buy_clicks)
VALUES (@asset_id, @day, @views, @unique_viewers, @preview_clicks, @buy_clicks)
ON CONFLICT (asset_id, day) DO UPDATE SET
    views = EXCLUDED.views, unique_viewers = EXCLUDED.unique_viewers,
    preview_clicks = EXCLUDED.preview_clicks, buy_clicks = EXCLUDED.buy_clicks;

-- name: RefreshPopularity :many
-- 30-day weighted activity; returns only assets whose score changed.
WITH score AS (
    SELECT a.id, COALESCE(SUM(s.views + 5 * s.preview_clicks + 10 * s.buy_clicks + 50 * s.sales), 0)::bigint AS p
    FROM assets a
    LEFT JOIN asset_stats_daily s ON s.asset_id = a.id AND s.day >= CURRENT_DATE - 30
    WHERE a.popularity > 0 OR s.asset_id IS NOT NULL
    GROUP BY a.id
)
UPDATE assets SET popularity = score.p
FROM score WHERE assets.id = score.id AND assets.popularity <> score.p
RETURNING assets.id;

-- name: ListOwnerStats :many
SELECT s.asset_id, s.day, s.views, s.unique_viewers, s.preview_clicks, s.buy_clicks,
       s.sales, s.revenue_vnd, s.revenue_wei::text AS revenue_wei
FROM asset_stats_daily s JOIN assets a ON a.id = s.asset_id
WHERE a.owner_id = @owner_id AND s.day BETWEEN @from_day AND @to_day
  AND (sqlc.narg('asset_id')::uuid IS NULL OR s.asset_id = sqlc.narg('asset_id'))
ORDER BY s.day, s.asset_id;

-- name: RemoveCartItemByGrant :exec
-- A paid asset leaves the buyer's cart (ADR-047).
DELETE FROM cart_items WHERE buyer_id = @account_id AND asset_id = @asset_id;
