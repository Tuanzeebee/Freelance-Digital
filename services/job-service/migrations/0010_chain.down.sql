-- Refuse while any chain event exists: the anchored roots on chain prove nothing without them.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM job.chain_events) THEN
    RAISE EXCEPTION 'refusing to roll back 0010_chain: chain events exist';
  END IF;
END $$;

DROP TABLE IF EXISTS job.anchor_leaves;
DROP TABLE IF EXISTS job.anchor_batches;
DROP TABLE IF EXISTS job.chain_events;
