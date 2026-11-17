-- Only this service's views; schema admin_read and role admin_reader are shared (ADR-036 D2).
DROP VIEW IF EXISTS admin_read.billing_credit_usage;
DROP VIEW IF EXISTS admin_read.billing_invoices;
DROP VIEW IF EXISTS admin_read.billing_subscriptions;
