-- Retention of delivery files (docs/planning/delivery-milestone 04 §5, 06 §6; D13). A delivered file's
-- object is purged 12 months after its contract closed: object_purged_at is set, while the row, its hash
-- and metadata, the deliveries, the reviews and the chain stay (a download answers 410 FILE_EXPIRED).
-- attachments_delivery_frozen (0018) leaves this column free. Legal holds (D21, job.retention_holds) are
-- not part of it yet, so job-service refuses to purge for real in production (RETENTION_DRY_RUN).
-- Idempotent like 0019: the migration tests apply it to the 0018-0020 schemas the current code reads.
ALTER TABLE job.attachments ADD COLUMN IF NOT EXISTS object_purged_at TIMESTAMPTZ;

-- the retention round: unsubmitted delivery files, and delivered files not purged yet
CREATE INDEX IF NOT EXISTS idx_attachments_delivery_unsubmitted ON job.attachments (created_at)
  WHERE purpose = 'delivery' AND delivery_id IS NULL AND deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_attachments_delivery_unpurged ON job.attachments (contract_id)
  WHERE delivery_id IS NOT NULL AND object_purged_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_contracts_closed ON job.contracts (closed_at) WHERE closed_at IS NOT NULL;
