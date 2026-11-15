-- ADR-048 §7 (D12): per-client plan limit for open jobs, a projection of
-- billing.entitlement.changed. Only publishing or reopening one more job is checked; jobs already
-- open over the limit stay open and take proposals.
CREATE TABLE job.plan_limits (
    account_id    UUID PRIMARY KEY,
    plan          TEXT NOT NULL,
    project_limit INT CHECK (project_limit > 0),  -- NULL = unlimited
    version       BIGINT NOT NULL DEFAULT 0,      -- 0 = Free default, before any event
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
