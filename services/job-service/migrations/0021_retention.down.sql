-- A purged object cannot come back: refuse while any row records one, so an older build never offers
-- a download of a file that is gone.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM job.attachments WHERE object_purged_at IS NOT NULL) THEN
    RAISE EXCEPTION '0021 down: delivery files were purged (object_purged_at set); cannot roll back';
  END IF;
END $$;

DROP INDEX IF EXISTS job.idx_contracts_closed;
DROP INDEX IF EXISTS job.idx_attachments_delivery_unpurged;
DROP INDEX IF EXISTS job.idx_attachments_delivery_unsubmitted;
ALTER TABLE job.attachments DROP COLUMN IF EXISTS object_purged_at;
