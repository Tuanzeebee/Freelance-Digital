-- ADR-036: read-only views for Prova Admin. Schema admin_read and role admin_reader are shared
-- (created by user-service 0017); this file owns only its own views. No buyer invoice details,
-- no idempotency keys, no Stripe ids, no AI input or output (ADR-036 D4, ADR-048 R3).
CREATE SCHEMA IF NOT EXISTS admin_read;

CREATE OR REPLACE VIEW admin_read.billing_subscriptions AS
SELECT id, account_id, plan_code, rail, status, current_period_start, current_period_end,
       grace_ends_at, renew, created_at, updated_at
  FROM billing.subscriptions;

CREATE OR REPLACE VIEW admin_read.billing_invoices AS
SELECT id, number, account_id, subscription_id, kind, plan_code, rail, amount_vnd, is_intro,
       status, expires_at, paid_at, created_at
  FROM billing.invoices;

CREATE OR REPLACE VIEW admin_read.billing_credit_usage AS
SELECT account_id, kind, amount, reason, created_at
  FROM billing.credit_transactions;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'admin_reader') THEN
    GRANT USAGE ON SCHEMA admin_read TO admin_reader;
    GRANT SELECT ON admin_read.billing_subscriptions, admin_read.billing_invoices,
                    admin_read.billing_credit_usage TO admin_reader;
  END IF;
END $$;
