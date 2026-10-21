-- Refuse while any board event exists: they are the record of the work, and may already be in the chain.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM job.board_events) OR EXISTS (SELECT 1 FROM job.chain_events WHERE kind = 'board_event') THEN
    RAISE EXCEPTION 'refusing to roll back 0011_boards: board events exist';
  END IF;
END $$;

ALTER TABLE job.chain_events DROP CONSTRAINT chain_events_kind_check;
ALTER TABLE job.chain_events ADD CONSTRAINT chain_events_kind_check CHECK (kind IN ('nda_version','nda_accepted',
  'access','contract_version','contract_signature','contract_status'));

DROP TABLE IF EXISTS job.board_events;
DROP TABLE IF EXISTS job.card_checklist_items;
DROP TABLE IF EXISTS job.board_cards;
DROP TABLE IF EXISTS job.board_columns;
DROP TABLE IF EXISTS job.boards;
