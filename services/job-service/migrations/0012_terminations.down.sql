-- Refuse while any contract was terminated or any job reopened: the notes are the record of why a
-- contract ended, and may already be in the chain.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM job.contract_termination_notes) OR EXISTS (SELECT 1 FROM job.job_reopenings)
     OR EXISTS (SELECT 1 FROM job.contracts WHERE status = 'terminated')
     OR EXISTS (SELECT 1 FROM job.chain_events WHERE kind = 'termination_note') THEN
    RAISE EXCEPTION 'refusing to roll back 0012_terminations: terminated contracts or reopenings exist';
  END IF;
END $$;

ALTER TABLE job.chain_events DROP CONSTRAINT chain_events_kind_check;
ALTER TABLE job.chain_events ADD CONSTRAINT chain_events_kind_check CHECK (kind IN ('nda_version','nda_accepted',
  'access','contract_version','contract_signature','contract_status','board_event'));

DROP TABLE IF EXISTS job.job_reopenings;
DROP TABLE IF EXISTS job.contract_termination_notes;

ALTER TABLE job.contracts DROP COLUMN IF EXISTS termination_reason, DROP COLUMN IF EXISTS terminated_by;
ALTER TABLE job.contracts DROP CONSTRAINT contracts_status_check;
ALTER TABLE job.contracts ADD CONSTRAINT contracts_status_check
  CHECK (status IN ('draft','sent','signed','declined','cancelled'));
