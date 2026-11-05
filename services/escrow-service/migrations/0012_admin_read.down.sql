-- Only this service's views; schema admin_read and role admin_reader are shared (ADR-036 D2).
DROP VIEW IF EXISTS admin_read.refunds;
DROP VIEW IF EXISTS admin_read.payouts;
DROP VIEW IF EXISTS admin_read.orders;
