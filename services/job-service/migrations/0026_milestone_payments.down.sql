-- Refuse while any payment record exists: it may already be in the hash chain.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM job.milestone_payments) OR EXISTS (SELECT 1 FROM job.chain_events WHERE kind = 'milestone_payment') THEN
    RAISE EXCEPTION 'refusing to roll back 0026_milestone_payments: payment records exist';
  END IF;
END $$;

ALTER TABLE job.chain_events DROP CONSTRAINT chain_events_kind_check;
ALTER TABLE job.chain_events ADD CONSTRAINT chain_events_kind_check CHECK (kind IN ('nda_version','nda_accepted',
  'access','contract_version','contract_signature','contract_status','board_event','termination_note',
  'start_plan','progress_update','contract_reminder','delivery','delivery_review'));
DROP TABLE job.milestone_payments;
DROP FUNCTION job.milestone_payments_declared_cap();
