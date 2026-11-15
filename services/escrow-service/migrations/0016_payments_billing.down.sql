-- Fails if billing rows exist: they must be moved by hand first, never silently dropped.
ALTER TABLE escrow.payments DROP CONSTRAINT payments_match_status_check;
ALTER TABLE escrow.payments ADD CONSTRAINT payments_match_status_check
    CHECK (match_status IN ('matched','amount_mismatch','wrong_sender','late_accepted',
                            'late_after_expiry','duplicate_for_order','unmatched'));

ALTER TABLE escrow.ledger_entries DROP CONSTRAINT ledger_entries_account_check;
ALTER TABLE escrow.ledger_entries ADD CONSTRAINT ledger_entries_account_check
    CHECK (account IN ('bank_clearing','chain_clearing','escrow_liability','seller_payable',
                       'platform_revenue','holdback_liability','buyer_refundable','reserve_fund',
                       'unmatched_funds'));
