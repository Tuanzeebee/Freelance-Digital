-- Profile portfolio (user-service) learns about on-chain registration from asset.registered.
-- Assets registered before that event existed get one now, built like registeredPayload in
-- status_usecase.go. The user-service consumer is idempotent, so a replay adds no duplicate.
INSERT INTO asset_outbox (id, exchange, routing_key, payload)
SELECT gen_random_uuid(), 'fdasmart.events', 'asset.registered', jsonb_build_object(
    'event_id', gen_random_uuid(), 'schema_version', 1, 'asset_id', a.id, 'seller_id', a.owner_id,
    'title', a.title,
    'thumbnail_url', (SELECT '/api/v1/assets/' || a.id || '/images/' || (img->>'id') || '/thumb'
                      FROM jsonb_array_elements(COALESCE(a.images, '[]'::jsonb)) img
                      WHERE img->>'status' = 'approved' LIMIT 1),
    'tx_hash', COALESCE(a.tx_hash, ''), 'onchain_asset_id', COALESCE(a.onchain_asset_id, ''),
    'chain_id', COALESCE((a.attestation->>'chain_id')::bigint, 0),
    'at', COALESCE(a.registered_at, a.updated_at))
FROM assets a
-- Only assets with a registration tx: seeded demo rows marked REGISTERED without one are skipped.
WHERE a.status = 'REGISTERED' AND a.deleted_at IS NULL AND COALESCE(a.tx_hash, '') <> '';
