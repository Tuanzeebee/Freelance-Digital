-- A row-level trigger does not fire on TRUNCATE (0003), so the two append-only tables
-- get statement-level ones. forbid_mutation() raises SQLSTATE 55000 for any trigger.
CREATE TRIGGER nda_acceptances_no_truncate BEFORE TRUNCATE ON job.nda_acceptances
  FOR EACH STATEMENT EXECUTE FUNCTION job.forbid_mutation();
CREATE TRIGGER access_log_no_truncate BEFORE TRUNCATE ON job.access_log
  FOR EACH STATEMENT EXECUTE FUNCTION job.forbid_mutation();
