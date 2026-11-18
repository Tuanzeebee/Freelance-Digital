-- name: UpsertSandboxAccount :execrows
-- An event older than the stored one changes nothing.
INSERT INTO sandbox_accounts (account_id, sandbox, updated_at)
VALUES (@account_id, @sandbox, @updated_at)
ON CONFLICT (account_id) DO UPDATE SET sandbox = EXCLUDED.sandbox, updated_at = EXCLUDED.updated_at
WHERE sandbox_accounts.updated_at < EXCLUDED.updated_at;

-- name: IsSandboxAccount :one
SELECT EXISTS (SELECT 1 FROM sandbox_accounts WHERE account_id = @account_id AND sandbox);

-- name: ListOwnerListedIDs :many
SELECT id FROM asset_rows WHERE owner_id = @owner_id AND sale_status = 'LISTED' AND deleted_at IS NULL;

-- name: ListSandboxListed :many
SELECT a.* FROM asset_rows a
JOIN sandbox_accounts s ON s.account_id = a.owner_id AND s.sandbox
WHERE a.sale_status = 'LISTED' AND a.deleted_at IS NULL
ORDER BY a.listed_at DESC, a.id DESC
LIMIT @page_size;
