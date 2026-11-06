ALTER TABLE dispute.decision_signatures DROP CONSTRAINT decision_signatures_domain_recorded;
ALTER TABLE dispute.decision_signatures DROP COLUMN domain_salt, DROP COLUMN chain_id;
