-- ADR-048 §3: a bank transfer for a billing-service plan invoice (PVS code, no order code) is
-- stored as match_status 'billing' and its money posted to subscription_revenue.
ALTER TABLE escrow.payments DROP CONSTRAINT payments_match_status_check;
ALTER TABLE escrow.payments ADD CONSTRAINT payments_match_status_check
    CHECK (match_status IN ('matched','amount_mismatch','wrong_sender','late_accepted',
                            'late_after_expiry','duplicate_for_order','unmatched','billing'));

ALTER TABLE escrow.ledger_entries DROP CONSTRAINT ledger_entries_account_check;
ALTER TABLE escrow.ledger_entries ADD CONSTRAINT ledger_entries_account_check
    CHECK (account IN ('bank_clearing','chain_clearing','escrow_liability','seller_payable',
                       'platform_revenue','holdback_liability','buyer_refundable','reserve_fund',
                       'unmatched_funds','subscription_revenue'));
