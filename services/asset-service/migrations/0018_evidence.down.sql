-- Receipts may already be anchored on chain: dropping them would leave public roots nobody can
-- prove. Refuse while any exist (rollback = EVIDENCE_ENABLED=false, not this file).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM evidence_receipts) THEN
    RAISE EXCEPTION 'evidence_receipts is not empty: turn EVIDENCE_ENABLED off instead of migrating down';
  END IF;
END $$;
DROP TABLE evidence_anchor_leaves;
DROP TABLE evidence_anchor_batches;
DROP TABLE evidence_receipts;
DROP FUNCTION evidence_forbid_mutation();
DROP TABLE asset_files;
