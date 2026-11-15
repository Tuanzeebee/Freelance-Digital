-- Billing admin (docs/superpowers/specs/2026-11-15-billing-admin-design.md §3.1).
-- A plan an admin grants has no invoice and no payer: rail 'manual'.
ALTER TABLE billing.subscriptions DROP CONSTRAINT subscriptions_rail_check;
ALTER TABLE billing.subscriptions ADD CONSTRAINT subscriptions_rail_check CHECK (rail IN ('vietqr','stripe','manual'));

-- Every admin write, append-only: who, what, before and after, and the reason they typed.
CREATE TABLE billing.admin_audit (
    id         BIGSERIAL PRIMARY KEY,
    admin_id   UUID NOT NULL,
    action     TEXT NOT NULL CHECK (action IN ('grant_plan','extend_plan','adjust_credits','renew_off',
                                               'update_plan','update_ai_action')),
    account_id UUID,
    target     TEXT,
    before     JSONB,
    after      JSONB,
    reason     TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_admin_audit_account ON billing.admin_audit(account_id, created_at DESC);
CREATE INDEX idx_admin_audit_action  ON billing.admin_audit(action, created_at DESC);

CREATE SCHEMA IF NOT EXISTS admin_read;
CREATE OR REPLACE VIEW admin_read.billing_admin_audit AS
SELECT id, admin_id, action, account_id, target, before::text AS before, after::text AS after, reason, created_at
  FROM billing.admin_audit;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'admin_reader') THEN
    GRANT SELECT ON admin_read.billing_admin_audit TO admin_reader;
  END IF;
END $$;
