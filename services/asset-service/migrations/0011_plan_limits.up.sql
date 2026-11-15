-- ADR-048 §7 (D12): per-account plan limit, a projection of billing.entitlement.changed. Only
-- listing one more asset is checked; listings already over the limit stay on sale. The table is
-- not named "entitlements": that is download rights here.
CREATE TABLE plan_limits (
    account_id    UUID PRIMARY KEY,
    plan          TEXT NOT NULL,
    project_limit INT CHECK (project_limit > 0),  -- NULL = unlimited
    version       BIGINT NOT NULL DEFAULT 0,      -- 0 = Free default, before any event
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
