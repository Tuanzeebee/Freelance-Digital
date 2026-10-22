-- Refuse while any plan, update or reminder exists: they are evidence and may already be in the chain.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM job.contract_start_plans) OR EXISTS (SELECT 1 FROM job.contract_progress_updates)
     OR EXISTS (SELECT 1 FROM job.contract_reminders)
     OR EXISTS (SELECT 1 FROM job.chain_events WHERE kind IN ('start_plan','progress_update','contract_reminder')) THEN
    RAISE EXCEPTION 'refusing to roll back 0013_progress: start plans, progress updates or reminders exist';
  END IF;
END $$;

ALTER TABLE job.chain_events DROP CONSTRAINT chain_events_kind_check;
ALTER TABLE job.chain_events ADD CONSTRAINT chain_events_kind_check CHECK (kind IN ('nda_version','nda_accepted',
  'access','contract_version','contract_signature','contract_status','board_event','termination_note'));

DROP TABLE IF EXISTS job.contract_reminders;
DROP TABLE IF EXISTS job.contract_progress_updates;
DROP TABLE IF EXISTS job.contract_start_plans;
