-- Only this service's view (admin_read and admin_reader are shared, ADR-036 D2).
DROP VIEW IF EXISTS admin_read.billing_admin_audit;
DROP TABLE IF EXISTS billing.admin_audit;
-- Manual plans may exist by now: the old rule comes back for new rows only.
ALTER TABLE billing.subscriptions DROP CONSTRAINT subscriptions_rail_check;
ALTER TABLE billing.subscriptions ADD CONSTRAINT subscriptions_rail_check CHECK (rail IN ('vietqr','stripe')) NOT VALID;
