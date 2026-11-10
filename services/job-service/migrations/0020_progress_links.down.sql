-- Refuse once an update has links: dropping them would lose evidence already in the hash chain.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM job.contract_progress_updates WHERE links <> '[]'::jsonb) THEN
    RAISE EXCEPTION 'refusing to roll back 0020_progress_links: progress updates with links exist';
  END IF;
END $$;

ALTER TABLE job.contract_progress_updates DROP COLUMN links;
