-- ADR-048 §7 (D12): plan limits on listing.

-- name: EnsurePlanLimit :exec
-- A missing row is the Free default (limit 3, version 0), created so it can be locked.
INSERT INTO plan_limits (account_id, plan, project_limit, version) VALUES (@account_id, 'free', 3, 0)
ON CONFLICT (account_id) DO NOTHING;

-- name: LockPlanLimit :one
SELECT account_id, plan, project_limit, version FROM plan_limits WHERE account_id = @account_id FOR UPDATE;

-- name: UpsertPlanLimit :exec
-- Newer versions only: an old event redelivered after a newer one changes nothing.
INSERT INTO plan_limits (account_id, plan, project_limit, version)
VALUES (@account_id, @plan, sqlc.narg('project_limit'), @version)
ON CONFLICT (account_id) DO UPDATE SET
    plan = EXCLUDED.plan, project_limit = EXCLUDED.project_limit, version = EXCLUDED.version, updated_at = NOW()
WHERE plan_limits.version < EXCLUDED.version;

-- name: CountListed :one
SELECT count(*)::int FROM assets WHERE owner_id = @owner_id AND sale_status = 'LISTED' AND deleted_at IS NULL;
