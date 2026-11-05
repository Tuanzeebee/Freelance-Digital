-- Refuses once a wallet is registered: dropping the registry would leave
-- signed decisions unverifiable. A refused down leaves the DB marked dirty;
-- recover with `migrate force 8` (HANDOVER §6).
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM dispute.arbiter_wallets) THEN
    RAISE EXCEPTION 'dispute 0008 down refused: arbiter wallets exist (signed decisions would no longer verify)';
  END IF;
END $$;
DROP VIEW IF EXISTS admin_read.decision_signatures;
DROP VIEW IF EXISTS admin_read.arbiter_wallets;
DROP TABLE dispute.decision_signatures;
DROP TABLE dispute.arbiter_wallets;
DROP FUNCTION dispute.arbiter_wallet_fill_once();
DROP TABLE dispute.dev_clock;
