-- Refuses (CHECK violation) once a payment or refund used license_unavailable:
-- that history must be exported before rolling back.
ALTER TABLE escrow.refunds DROP CONSTRAINT refunds_reason_check;
ALTER TABLE escrow.refunds ADD CONSTRAINT refunds_reason_check CHECK (reason IN ('amount_mismatch','wrong_sender',
    'late_payment','duplicate_payment','unmatched','dispute_buyer','clawback'));
ALTER TABLE escrow.payments DROP CONSTRAINT payments_match_status_check;
ALTER TABLE escrow.payments ADD CONSTRAINT payments_match_status_check
    CHECK (match_status IN ('matched','amount_mismatch','wrong_sender','late_accepted',
                            'late_after_expiry','duplicate_for_order','unmatched','billing'));

DROP INDEX escrow.idx_orders_asset_license;
ALTER TABLE escrow.orders
    DROP CONSTRAINT orders_license_terms_pair,
    DROP CONSTRAINT orders_license_slots_extended,
    DROP COLUMN terms_accepted_at,
    DROP COLUMN terms_version,
    DROP COLUMN project_name,
    DROP COLUMN license_slots,
    DROP COLUMN license_tier;
ALTER TABLE escrow.offers DROP COLUMN licenses;
