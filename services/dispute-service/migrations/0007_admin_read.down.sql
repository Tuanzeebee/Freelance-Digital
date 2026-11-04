-- Only this service's views; schema admin_read and role admin_reader are shared (ADR-036 D2).
DROP VIEW IF EXISTS admin_read.violation_reports;
DROP VIEW IF EXISTS admin_read.cases;
