-- Refuse while an event still waits to be published: the table is the only copy of a
-- notification promised in an already committed transaction. Published rows are history.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM job.outbox WHERE published_at IS NULL) THEN
    RAISE EXCEPTION 'refusing to roll back 0006_outbox: unpublished outbox rows exist';
  END IF;
END $$;

DROP TABLE IF EXISTS job.outbox;
