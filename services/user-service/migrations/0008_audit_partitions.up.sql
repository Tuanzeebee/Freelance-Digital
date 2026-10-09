-- audit_logs only had monthly partitions for 2026, so every audit insert from
-- 2027-01-01 would fail ("no partition of relation audit_logs found for row").
--   * audit_logs_default catches rows of any month without a partition, so an
--     audit row is never lost even if maintenance stops.
--   * ensure_audit_log_partitions(n) creates the partitions of the current month
--     and the next n months (user-service calls it at startup and daily). Rows of
--     that month already sitting in the default are moved into the new partition
--     in the same transaction; otherwise ATTACH would fail.
CREATE TABLE IF NOT EXISTS audit_logs_default PARTITION OF audit_logs DEFAULT;

CREATE OR REPLACE FUNCTION ensure_audit_log_partitions(months_ahead int, from_month date DEFAULT CURRENT_DATE)
RETURNS int LANGUAGE plpgsql AS $$
DECLARE
    first_month date := date_trunc('month', from_month)::date;
    month_start date;
    lo          timestamptz;
    hi          timestamptz;
    part        text;
    created     int := 0;
BEGIN
    IF months_ahead < 0 OR months_ahead > 24 THEN
        RAISE EXCEPTION 'ensure_audit_log_partitions: months_ahead must be between 0 and 24, got %', months_ahead;
    END IF;
    -- Replicas may run this at the same moment; serialise them.
    PERFORM pg_advisory_xact_lock(hashtext('audit_logs_partitions'));
    FOR i IN 0..months_ahead LOOP
        month_start := (first_month + make_interval(months => i))::date;
        part := 'audit_logs_' || to_char(month_start, 'YYYY_MM');
        CONTINUE WHEN to_regclass(part) IS NOT NULL;
        lo := month_start::timestamp AT TIME ZONE 'UTC';
        hi := (month_start + interval '1 month')::timestamp AT TIME ZONE 'UTC';
        EXECUTE format('CREATE TABLE %I (LIKE audit_logs INCLUDING DEFAULTS INCLUDING CONSTRAINTS)', part);
        EXECUTE format('WITH moved AS (DELETE FROM audit_logs_default WHERE created_at >= $1 AND created_at < $2 RETURNING *) '
                       'INSERT INTO %I SELECT * FROM moved', part) USING lo, hi;
        EXECUTE format('ALTER TABLE audit_logs ATTACH PARTITION %I FOR VALUES FROM (%L) TO (%L)', part, lo, hi);
        created := created + 1;
    END LOOP;
    RETURN created;
END $$;

SELECT ensure_audit_log_partitions(3);
