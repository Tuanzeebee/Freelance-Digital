-- Refuse while any delivery evidence exists: it may already be in the hash chain.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM job.deliveries) OR EXISTS (SELECT 1 FROM job.delivery_reviews)
     OR EXISTS (SELECT 1 FROM job.attachments WHERE purpose = 'delivery')
     OR EXISTS (SELECT 1 FROM job.contracts WHERE status = 'completed')
     OR EXISTS (SELECT 1 FROM job.contract_reminders WHERE kind IN ('review_due_soon','review_overdue'))
     OR EXISTS (SELECT 1 FROM job.access_log WHERE reason_code IS NOT NULL)
     OR EXISTS (SELECT 1 FROM job.chain_events WHERE kind IN ('delivery','delivery_review')) THEN
    RAISE EXCEPTION 'refusing to roll back 0018_deliveries: deliveries, reviews, delivery files or completed contracts exist';
  END IF;
END $$;

ALTER TABLE job.chain_events DROP CONSTRAINT chain_events_kind_check;
ALTER TABLE job.chain_events ADD CONSTRAINT chain_events_kind_check CHECK (kind IN ('nda_version','nda_accepted',
  'access','contract_version','contract_signature','contract_status','board_event','termination_note',
  'start_plan','progress_update','contract_reminder'));

ALTER TABLE job.access_log DROP CONSTRAINT access_log_reason_shape, DROP COLUMN reason_text, DROP COLUMN reason_code;

ALTER TABLE job.contract_reminders DROP CONSTRAINT contract_reminders_kind_check;
ALTER TABLE job.contract_reminders ADD CONSTRAINT contract_reminders_kind_check CHECK (kind IN ('plan_missing',
  'start_due','start_overdue','start_final','milestone_due_soon','milestone_overdue'));

ALTER TABLE job.contracts DROP CONSTRAINT contracts_status_check;
ALTER TABLE job.contracts ADD CONSTRAINT contracts_status_check
  CHECK (status IN ('draft','sent','signed','declined','cancelled','terminated'));

DROP TRIGGER IF EXISTS attachments_delivery_no_delete ON job.attachments;
DROP TRIGGER IF EXISTS attachments_delivery_frozen ON job.attachments;
DROP FUNCTION IF EXISTS job.attachments_delivery_frozen();
DROP INDEX IF EXISTS job.idx_attachments_contract;
DROP INDEX IF EXISTS job.idx_attachments_delivery;
DROP INDEX IF EXISTS job.idx_attachments_delivery_pending;
ALTER TABLE job.attachments DROP CONSTRAINT attachments_delivery_link, DROP CONSTRAINT attachments_delivery_target,
  DROP CONSTRAINT attachments_purpose_check,
  ADD CONSTRAINT attachments_purpose_check CHECK (purpose IN ('brief','nda','logo'));
ALTER TABLE job.attachments DROP COLUMN delivery_id, DROP COLUMN milestone_seq, DROP COLUMN contract_id;

DROP TRIGGER IF EXISTS contract_milestones_frozen ON job.contract_milestones;
DROP FUNCTION IF EXISTS job.contract_milestones_frozen();

DROP TABLE IF EXISTS job.delivery_reviews;
DROP TABLE IF EXISTS job.deliveries;
DROP FUNCTION IF EXISTS job.deliveries_version_cap();
