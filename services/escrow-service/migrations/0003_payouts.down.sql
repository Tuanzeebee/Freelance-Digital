DROP TABLE IF EXISTS escrow.pii_access_log;
DROP TRIGGER IF EXISTS refunds_within_payment ON escrow.refunds;
DROP FUNCTION IF EXISTS escrow.refunds_within_payment();
DELETE FROM escrow.refunds WHERE reason = 'clawback';
ALTER TABLE escrow.refunds DROP CONSTRAINT refunds_reason_check;
ALTER TABLE escrow.refunds ADD CONSTRAINT refunds_reason_check CHECK (reason IN ('amount_mismatch','wrong_sender',
    'late_payment','duplicate_payment','unmatched','dispute_buyer'));
DROP TABLE IF EXISTS escrow.holdbacks;
DROP TABLE IF EXISTS escrow.payouts;
DROP TABLE IF EXISTS escrow.payout_accounts;
