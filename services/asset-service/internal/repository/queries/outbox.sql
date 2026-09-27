-- name: InsertOutbox :exec
INSERT INTO asset_outbox (id, exchange, routing_key, payload)
VALUES (@id, @exchange, @routing_key, @payload);

-- name: LockPendingOutbox :many
-- SKIP LOCKED lets several replicas drain the outbox without double-publishing.
SELECT id, exchange, routing_key, payload
FROM asset_outbox
WHERE published_at IS NULL
ORDER BY created_at, id
LIMIT @batch_size
FOR UPDATE SKIP LOCKED;

-- name: MarkOutboxPublished :exec
UPDATE asset_outbox SET published_at = NOW() WHERE id = ANY(@ids::uuid[]);

-- name: BumpOutboxAttempts :exec
UPDATE asset_outbox SET attempts = attempts + 1 WHERE id = @id;
