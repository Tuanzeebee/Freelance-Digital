-- ADR-053 (ADR-038 D8, 01_DESIGN §8): post_release cases come from escrow.claim_opened, on an
-- order already COMPLETED. amount = what the buyer asked for; max_amount = the holdback still
-- held when the claim opened, the ceiling of a staff ruling. Staff rulings on them carry an
-- amount (decisions.amount); the four-eyes proposal keeps it in proposed_amount.
ALTER TABLE dispute.cases DROP CONSTRAINT cases_kind_check;
ALTER TABLE dispute.cases ADD CONSTRAINT cases_kind_check
    CHECK (kind IN ('order_dispute','system_dispute','violation','post_release'));
ALTER TABLE dispute.cases ADD COLUMN max_amount NUMERIC(78,0),
                          ADD COLUMN proposed_amount NUMERIC(78,0) CHECK (proposed_amount >= 0);
ALTER TABLE dispute.cases ADD CONSTRAINT cases_post_release_max
    CHECK ((kind = 'post_release') = (max_amount IS NOT NULL) AND (max_amount IS NULL OR amount <= max_amount));

ALTER TABLE dispute.decisions ADD COLUMN amount NUMERIC(78,0) CHECK (amount >= 0);

DROP INDEX dispute.one_open_dispute_per_order;
CREATE UNIQUE INDEX one_open_dispute_per_order ON dispute.cases(order_id)
    WHERE kind IN ('order_dispute','system_dispute','post_release') AND status NOT IN ('CLOSED','FINAL','WITHDRAWN');
