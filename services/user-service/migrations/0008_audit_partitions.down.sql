-- Monthly partitions created by the function stay attached (valid without it).
-- Rows still in the default partition are dropped with it.
DROP FUNCTION IF EXISTS ensure_audit_log_partitions(int, date);
DROP TABLE IF EXISTS audit_logs_default;
