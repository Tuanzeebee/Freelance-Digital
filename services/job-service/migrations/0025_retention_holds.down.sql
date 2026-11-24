-- Refuse while any hold exists: dropping the table would let the next round purge held evidence.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM job.retention_holds) THEN
    RAISE EXCEPTION 'refusing to roll back 0025_retention_holds: holds exist';
  END IF;
END $$;

DROP TABLE job.retention_holds;
DROP FUNCTION job.retention_hold_release_once();
