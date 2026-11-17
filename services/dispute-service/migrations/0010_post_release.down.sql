DROP INDEX dispute.one_open_dispute_per_order;
CREATE UNIQUE INDEX one_open_dispute_per_order ON dispute.cases(order_id)
    WHERE kind IN ('order_dispute','system_dispute') AND status NOT IN ('CLOSED','FINAL','WITHDRAWN');
ALTER TABLE dispute.decisions DROP COLUMN amount;
ALTER TABLE dispute.cases DROP CONSTRAINT cases_post_release_max;
ALTER TABLE dispute.cases DROP COLUMN max_amount, DROP COLUMN proposed_amount;
ALTER TABLE dispute.cases DROP CONSTRAINT cases_kind_check;
ALTER TABLE dispute.cases ADD CONSTRAINT cases_kind_check CHECK (kind IN ('order_dispute','system_dispute','violation'));
