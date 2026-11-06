-- Each signature records the EIP-712 domain it was verified under (ADR-038 D7):
-- re-verification uses the stored chainId + salt, never the current config, so
-- a later EIP712_CHAIN_ID or APP_ENV change does not break past rulings.
-- ADD COLUMN without a default rewrites no row, so the append-only trigger is
-- untouched. Rows from before this migration keep NULL (dev data signed
-- without a salt, HANDOVER §6); NOT VALID enforces the check on new rows only.
ALTER TABLE dispute.decision_signatures
    ADD COLUMN chain_id    BIGINT,
    ADD COLUMN domain_salt BYTEA;
ALTER TABLE dispute.decision_signatures
    ADD CONSTRAINT decision_signatures_domain_recorded
    CHECK (chain_id IS NOT NULL AND chain_id > 0 AND domain_salt IS NOT NULL AND length(domain_salt) = 32) NOT VALID;
