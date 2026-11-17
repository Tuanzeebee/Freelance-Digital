-- ADR-050: an asset sells up to three licenses; one order buys one of them.
-- asset.listed / price_changed carry [{tier, price_vnd, price_avax_wei, slots,
-- attribution_required}]; an empty list is an offer projected before ADR-050
-- (a single legacy license at price_vnd / price_avax_wei).
ALTER TABLE escrow.offers ADD COLUMN licenses JSONB NOT NULL DEFAULT '[]';

-- The license snapshot of an order; NULL tier = a legacy order.
ALTER TABLE escrow.orders
    ADD COLUMN license_tier      TEXT CHECK (license_tier IN ('personal','commercial','extended')),
    ADD COLUMN license_slots     SMALLINT CHECK (license_slots BETWEEN 1 AND 10),
    ADD COLUMN project_name      TEXT CHECK (char_length(project_name) BETWEEN 1 AND 120),
    ADD COLUMN terms_version     TEXT CHECK (char_length(terms_version) BETWEEN 1 AND 32),
    ADD COLUMN terms_accepted_at TIMESTAMPTZ,
    ADD CONSTRAINT orders_license_slots_extended CHECK (license_slots IS NULL OR license_tier = 'extended'),
    ADD CONSTRAINT orders_license_terms_pair CHECK ((terms_version IS NULL) = (terms_accepted_at IS NULL));
-- Counting Extended slots and finding a sold exclusive license of an asset.
CREATE INDEX idx_orders_asset_license ON escrow.orders(asset_id, license_tier) WHERE license_tier IS NOT NULL;

-- A payment for an order whose license can no longer be granted (Extended
-- slots taken meanwhile, or the exclusive license sold) is refunded.
ALTER TABLE escrow.payments DROP CONSTRAINT payments_match_status_check;
ALTER TABLE escrow.payments ADD CONSTRAINT payments_match_status_check CHECK (match_status IN ('matched',
    'amount_mismatch','wrong_sender','late_accepted','late_after_expiry','duplicate_for_order','unmatched',
    'billing','license_unavailable'));
ALTER TABLE escrow.refunds DROP CONSTRAINT refunds_reason_check;
ALTER TABLE escrow.refunds ADD CONSTRAINT refunds_reason_check CHECK (reason IN ('amount_mismatch','wrong_sender',
    'late_payment','duplicate_payment','unmatched','dispute_buyer','clawback','license_unavailable'));
