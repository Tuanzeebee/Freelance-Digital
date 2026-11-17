-- A transfer with a valid PVS code that matches no invoice has no account: it is still recorded
-- (payment_mismatch) for the admin reconciliation queue (ADR-048 Part B ruling).
ALTER TABLE billing.subscription_transactions ALTER COLUMN account_id DROP NOT NULL;
