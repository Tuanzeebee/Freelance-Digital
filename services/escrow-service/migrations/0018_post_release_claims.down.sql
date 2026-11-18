DROP VIEW IF EXISTS admin_read.post_release_claims;
DROP TABLE IF EXISTS escrow.post_release_claims;
ALTER TABLE escrow.refunds DROP CONSTRAINT refunds_reason_check;
ALTER TABLE escrow.refunds ADD CONSTRAINT refunds_reason_check CHECK (reason IN ('amount_mismatch','wrong_sender',
    'late_payment','duplicate_payment','unmatched','dispute_buyer','clawback','license_unavailable'));
