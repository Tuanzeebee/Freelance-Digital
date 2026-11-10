-- Refuse while a mark exists: dropping it would turn a cleared false positive back into a strike.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM job.strike_reviews) THEN
    RAISE EXCEPTION 'refusing to roll back 0019_strike_reviews: false positive marks exist';
  END IF;
END $$;

DROP TABLE job.strike_reviews;
