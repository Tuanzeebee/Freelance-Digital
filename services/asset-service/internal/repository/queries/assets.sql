-- name: GetAsset :one
SELECT * FROM asset_rows WHERE id = $1 AND deleted_at IS NULL;

-- name: GetAssetByContentHash :one
SELECT * FROM asset_rows WHERE content_hash = $1 AND deleted_at IS NULL;

-- name: InsertAsset :exec
INSERT INTO assets (
    id, owner_id, content_hash, cid, title, status, version, parent_hash,
    size_bytes, file_count, seller_wallet, description, category, asset_type,
    tags, license, parent_asset_id, created_at, updated_at
) VALUES (
    @id, @owner_id, sqlc.narg('content_hash'), sqlc.narg('cid'), sqlc.narg('title'),
    @status, @version, sqlc.narg('parent_hash'), @size_bytes, @file_count,
    sqlc.narg('seller_wallet'), sqlc.narg('description'), sqlc.narg('category'),
    sqlc.narg('asset_type'), @tags, @license, sqlc.narg('parent_asset_id'),
    @created_at, @created_at
);

-- name: TransitionAsset :execrows
-- Compare-and-set on status: 0 rows means the asset moved (or never was in
-- @from_status) — the caller treats that as a stale/duplicate event.
UPDATE assets SET
    status            = @to_status,
    status_reason     = COALESCE(sqlc.narg('status_reason'), status_reason),
    detection_verdict = COALESCE(sqlc.narg('detection_verdict'), detection_verdict),
    detection_level   = COALESCE(sqlc.narg('detection_level'), detection_level),
    detection_report  = COALESCE(sqlc.narg('detection_report'), detection_report),
    tx_hash           = COALESCE(sqlc.narg('tx_hash'), tx_hash),
    onchain_asset_id  = COALESCE(sqlc.narg('onchain_asset_id'), onchain_asset_id),
    registered_at     = CASE WHEN @set_registered_at::bool THEN NOW() ELSE registered_at END,
    content_hash      = COALESCE(sqlc.narg('content_hash'), content_hash),
    size_bytes        = COALESCE(sqlc.narg('size_bytes'), size_bytes),
    file_count        = COALESCE(sqlc.narg('file_count'), file_count),
    preview           = COALESCE(sqlc.narg('preview'), preview),
    updated_at        = NOW()
WHERE id = @id AND status = @from_status AND deleted_at IS NULL;

-- name: InsertStatusHistory :exec
INSERT INTO asset_status_history (asset_id, from_status, to_status, cause, detail)
VALUES (@asset_id, sqlc.narg('from_status'), @to_status, @cause, sqlc.narg('detail'));

-- name: ListStatusHistory :many
SELECT * FROM asset_status_history WHERE asset_id = $1 ORDER BY created_at, id;

-- name: SealAsset :execrows
-- Records the encrypted original; idempotent (a sealed asset is left alone).
UPDATE assets SET original_key = @original_key, dek_encrypted = @dek_encrypted,
    staging_key = NULL, updated_at = NOW()
WHERE id = @id AND original_key IS NULL;

-- name: ClearStagingKey :exec
UPDATE assets SET staging_key = NULL, updated_at = NOW() WHERE id = @id;

-- name: SoftDeleteAsset :execrows
-- Frees the content hash so the owner can upload the same bundle again.
UPDATE assets SET deleted_at = NOW(), content_hash = NULL, updated_at = NOW()
WHERE id = @id AND owner_id = @owner_id AND deleted_at IS NULL
  AND status NOT IN ('REGISTERING', 'REGISTERED');

-- name: ListStaleAssets :many
SELECT * FROM asset_rows
WHERE status = @status AND updated_at < @older_than AND deleted_at IS NULL
ORDER BY updated_at
LIMIT @batch_size;

-- name: CategoryExists :one
SELECT EXISTS (SELECT 1 FROM asset_categories WHERE slug = @slug AND is_active);

-- name: InsertUploadSession :exec
INSERT INTO upload_sessions (asset_id, s3_upload_id, object_key, declared_size, declared_sha256, expires_at)
VALUES (@asset_id, @s3_upload_id, @object_key, @declared_size, sqlc.narg('declared_sha256'), @expires_at);

-- name: GetUploadSession :one
SELECT * FROM upload_sessions WHERE asset_id = @asset_id;

-- name: CompleteUploadSession :exec
UPDATE upload_sessions SET completed_at = NOW() WHERE asset_id = @asset_id;

-- name: SetStagingKey :exec
UPDATE assets SET staging_key = @staging_key, updated_at = NOW() WHERE id = @id;

-- name: SetAttestation :execrows
-- Stores a registrar attestation; only while the asset is waiting for its
-- register() tx (PASSED) and still bound to the same wallet.
UPDATE assets SET attestation = @attestation, updated_at = NOW()
WHERE id = @id AND status = 'PASSED' AND lower(seller_wallet) = lower(@seller_wallet::text) AND deleted_at IS NULL;

-- name: UpdateAssetMetadata :execrows
-- Optimistic concurrency: @expected_updated_at is the ETag the client read.
-- Content (hash, files, version) is never editable here.
UPDATE assets SET
    title          = COALESCE(sqlc.narg('title'), title),
    description    = COALESCE(sqlc.narg('description'), description),
    category       = COALESCE(sqlc.narg('category'), category),
    tags           = COALESCE(sqlc.narg('tags')::text[], tags),
    license        = COALESCE(sqlc.narg('license'), license),
    price_vnd      = COALESCE(sqlc.narg('price_vnd'), price_vnd),
    -- '' clears it: a license set with no testnet price (ADR-054).
    price_avax_wei = CASE WHEN sqlc.narg('price_avax_wei')::text = '' THEN NULL
                          ELSE COALESCE(CAST(NULLIF(sqlc.narg('price_avax_wei')::text, '') AS numeric), price_avax_wei) END,
    updated_at     = NOW()
WHERE id = @id AND owner_id = @owner_id AND updated_at = @expected_updated_at AND deleted_at IS NULL;

-- name: SetSaleStatus :execrows
-- CAS on sale_status. listed_at marks the (re)listing time for "newest".
-- A frozen asset (violation review, ADR-006) cannot be put back on sale.
UPDATE assets SET
    sale_status = @to_status::text,
    listed_at   = CASE WHEN @to_status::text = 'LISTED' THEN NOW() ELSE listed_at END,
    updated_at  = NOW()
WHERE id = @id AND owner_id = @owner_id AND sale_status = @from_status AND deleted_at IS NULL
  AND (@to_status::text <> 'LISTED' OR NOT EXISTS (SELECT 1 FROM asset_freezes f WHERE f.asset_id = assets.id))
  -- ADR-050 D3: an asset whose exclusive license is sold never goes back on sale.
  AND (@to_status::text <> 'LISTED' OR NOT EXISTS (SELECT 1 FROM issued_licenses l
       WHERE l.asset_id = assets.id AND l.tier = 'extended' AND l.slots = 1 AND l.revoked_at IS NULL));

-- name: ListListedNewest :many
SELECT * FROM asset_rows
WHERE sale_status = 'LISTED' AND deleted_at IS NULL
  AND (@include_demo::boolean OR NOT EXISTS (SELECT 1 FROM sandbox_accounts s WHERE s.account_id = asset_rows.owner_id AND s.sandbox))
  AND (sqlc.narg('category')::text IS NULL OR category = sqlc.narg('category'))
  AND (sqlc.narg('asset_type')::text IS NULL OR asset_type = sqlc.narg('asset_type'))
  AND (sqlc.narg('after_listed_at')::timestamptz IS NULL
       OR (listed_at, id) < (sqlc.narg('after_listed_at')::timestamptz, @after_id::uuid))
ORDER BY listed_at DESC, id DESC
LIMIT @page_size;

-- name: ListListedPriceAsc :many
SELECT * FROM asset_rows
WHERE sale_status = 'LISTED' AND deleted_at IS NULL
  AND (@include_demo::boolean OR NOT EXISTS (SELECT 1 FROM sandbox_accounts s WHERE s.account_id = asset_rows.owner_id AND s.sandbox))
  AND (sqlc.narg('category')::text IS NULL OR category = sqlc.narg('category'))
  AND (sqlc.narg('asset_type')::text IS NULL OR asset_type = sqlc.narg('asset_type'))
  AND (sqlc.narg('after_price')::bigint IS NULL
       OR (price_vnd, id) > (sqlc.narg('after_price')::bigint, @after_id::uuid))
ORDER BY price_vnd, id
LIMIT @page_size;

-- name: ListListedPriceDesc :many
SELECT * FROM asset_rows
WHERE sale_status = 'LISTED' AND deleted_at IS NULL
  AND (@include_demo::boolean OR NOT EXISTS (SELECT 1 FROM sandbox_accounts s WHERE s.account_id = asset_rows.owner_id AND s.sandbox))
  AND (sqlc.narg('category')::text IS NULL OR category = sqlc.narg('category'))
  AND (sqlc.narg('asset_type')::text IS NULL OR asset_type = sqlc.narg('asset_type'))
  AND (sqlc.narg('after_price')::bigint IS NULL
       OR (price_vnd, id) < (sqlc.narg('after_price')::bigint, @after_id::uuid))
ORDER BY price_vnd DESC, id DESC
LIMIT @page_size;

-- name: ListOwnerAssets :many
SELECT * FROM asset_rows
WHERE owner_id = @owner_id AND deleted_at IS NULL
  AND (sqlc.narg('status')::text IS NULL OR status = sqlc.narg('status'))
  AND (sqlc.narg('after_created_at')::timestamptz IS NULL
       OR (created_at, id) < (sqlc.narg('after_created_at')::timestamptz, @after_id::uuid))
ORDER BY created_at DESC, id DESC
LIMIT @page_size;

-- name: ListAllListed :many
-- Reindex source, keyset by id. Demo listings are indexed too, flagged (ADR-054).
SELECT * FROM asset_rows
WHERE sale_status = 'LISTED' AND deleted_at IS NULL AND id > @after_id
ORDER BY id
LIMIT @page_size;

-- name: ListCategories :many
SELECT slug, name_vi, name_en, parent_slug FROM asset_categories WHERE is_active ORDER BY slug;

-- name: ListListedPopular :many
SELECT * FROM asset_rows
WHERE sale_status = 'LISTED' AND deleted_at IS NULL
  AND (@include_demo::boolean OR NOT EXISTS (SELECT 1 FROM sandbox_accounts s WHERE s.account_id = asset_rows.owner_id AND s.sandbox))
  AND (sqlc.narg('category')::text IS NULL OR category = sqlc.narg('category'))
  AND (sqlc.narg('asset_type')::text IS NULL OR asset_type = sqlc.narg('asset_type'))
  AND (sqlc.narg('after_popularity')::bigint IS NULL
       OR (popularity, id) < (sqlc.narg('after_popularity')::bigint, @after_id::uuid))
ORDER BY popularity DESC, id DESC
LIMIT @page_size;

-- name: ListHoldAssets :many
-- Moderation queue, oldest first.
SELECT * FROM asset_rows WHERE status = 'HOLD' AND deleted_at IS NULL
ORDER BY updated_at, id LIMIT @page_size;

-- name: LockSaleStatus :one
-- Serialises a freeze with the owner's list/unlist of the same asset.
SELECT sale_status FROM assets WHERE id = @id AND deleted_at IS NULL FOR UPDATE;

-- name: InsertFreeze :execrows
-- One freeze per asset; a redelivered violation.frozen inserts nothing.
INSERT INTO asset_freezes (asset_id, case_id, was_listed)
VALUES (@asset_id, @case_id, @was_listed)
ON CONFLICT (asset_id) DO NOTHING;

-- name: PauseFrozen :execrows
UPDATE assets SET sale_status = 'PAUSED', updated_at = NOW()
WHERE id = @id AND sale_status = 'LISTED';

-- name: DeleteFreeze :many
-- Only the case that froze the asset lifts it.
DELETE FROM asset_freezes WHERE asset_id = @asset_id AND case_id = @case_id RETURNING was_listed;

-- name: RelistUnfrozen :execrows
UPDATE assets SET sale_status = 'LISTED', listed_at = NOW(), updated_at = NOW()
WHERE id = @id AND sale_status = 'PAUSED' AND status = 'REGISTERED'
  AND price_vnd IS NOT NULL AND deleted_at IS NULL;

-- name: IsFrozen :one
SELECT EXISTS (SELECT 1 FROM asset_freezes WHERE asset_id = @asset_id);

-- name: RemoveForViolation :execrows
-- Module 06 enforcement: soft delete that KEEPS content_hash (UNIQUE), so the
-- removed bundle cannot be uploaded again.
UPDATE assets SET deleted_at = NOW(), updated_at = NOW(),
  sale_status = CASE WHEN sale_status = 'LISTED' THEN 'PAUSED' ELSE sale_status END
WHERE id = @id AND deleted_at IS NULL;

-- name: RestoreAfterAppeal :execrows
-- Module 06 Phase 8: a removal overturned on appeal. Only a violation removal
-- keeps content_hash (an owner delete clears it); the sale stays PAUSED.
UPDATE assets SET deleted_at = NULL, updated_at = NOW()
WHERE id = @id AND deleted_at IS NOT NULL AND content_hash IS NOT NULL;

-- name: DeleteAssetFreezes :exec
DELETE FROM asset_freezes WHERE asset_id = @asset_id;

-- name: LockAsset :one
-- Serialises edits of the preview images (ADR-035).
SELECT id FROM assets WHERE id = @id AND deleted_at IS NULL FOR UPDATE;

-- name: SetAssetImages :exec
-- Leaves updated_at alone: it is the PATCH ETag, and adding a photo must not
-- make the seller's open edit form stale.
UPDATE assets SET images = @images WHERE id = @id;

-- name: ListAssetsWithPendingImages :many
-- Moderation sweep source (ADR-035 D10).
SELECT * FROM asset_rows
WHERE deleted_at IS NULL AND images @> '[{"status":"pending"}]'::jsonb
ORDER BY id
LIMIT @batch_size;
