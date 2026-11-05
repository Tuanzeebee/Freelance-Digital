-- Verified escrow P5 (docs/escrow/01_DESIGN.md §5, §6; ADR-038 D6, D7):
-- the demo clock, staff arbiter wallets and EIP-712 signatures on staff
-- decisions.

-- Demo clock offset (development/test only): escrow's POST /dev/clock reaches
-- this through dev.clock_advanced; dispute keeps the largest offset seen.
CREATE TABLE dispute.dev_clock (
    id             BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (id),
    offset_seconds BIGINT NOT NULL CHECK (offset_seconds >= 0),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Staff wallets allowed to sign decisions (O7). Only appended and filled in
-- once, never deleted, so an old decision always verifies against the wallet
-- that was valid when it was signed.
CREATE TABLE dispute.arbiter_wallets (
    id            UUID PRIMARY KEY,
    account_id    UUID NOT NULL,
    address       TEXT NOT NULL CHECK (address ~ '^0x[0-9a-f]{40}$'),
    reg_nonce     NUMERIC(78,0) NOT NULL CHECK (reg_nonce >= 0),
    reg_deadline  TIMESTAMPTZ NOT NULL,
    proof_sig     BYTEA NOT NULL CHECK (length(proof_sig) = 65),  -- the ArbiterRegistration signature
    registered_at TIMESTAMPTZ NOT NULL,
    approved_by   UUID CHECK (approved_by <> account_id),         -- an admin other than the registrant
    valid_from    TIMESTAMPTZ,                                    -- = approval time; NULL = pending
    revoked_by    UUID,
    revoked_at    TIMESTAMPTZ,                                    -- revoked, or rejected while pending
    CHECK ((approved_by IS NULL) = (valid_from IS NULL)),
    CHECK ((revoked_by IS NULL) = (revoked_at IS NULL)),
    CHECK (revoked_at IS NULL OR valid_from IS NULL OR revoked_at >= valid_from),
    UNIQUE (address, reg_nonce)                                   -- a registration signature is used once
);
-- one live owner per address; one live (active or pending) wallet per staff member
CREATE UNIQUE INDEX uq_arbiter_address_live ON dispute.arbiter_wallets(address) WHERE revoked_at IS NULL;
CREATE UNIQUE INDEX uq_arbiter_account_live ON dispute.arbiter_wallets(account_id) WHERE revoked_at IS NULL;
CREATE INDEX idx_arbiter_wallets_account ON dispute.arbiter_wallets(account_id);

CREATE FUNCTION dispute.arbiter_wallet_fill_once() RETURNS trigger AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'arbiter_wallets rows are never deleted' USING ERRCODE = '55000';
    END IF;
    IF (NEW.id, NEW.account_id, NEW.address, NEW.reg_nonce, NEW.reg_deadline, NEW.proof_sig, NEW.registered_at)
       IS DISTINCT FROM
       (OLD.id, OLD.account_id, OLD.address, OLD.reg_nonce, OLD.reg_deadline, OLD.proof_sig, OLD.registered_at)
    OR (OLD.valid_from IS NOT NULL AND (NEW.approved_by, NEW.valid_from) IS DISTINCT FROM (OLD.approved_by, OLD.valid_from))
    OR (OLD.revoked_at IS NOT NULL AND (NEW.revoked_by, NEW.revoked_at) IS DISTINCT FROM (OLD.revoked_by, OLD.revoked_at))
    OR (OLD.revoked_at IS NOT NULL AND OLD.valid_from IS NULL AND NEW.valid_from IS NOT NULL) THEN
        RAISE EXCEPTION 'arbiter_wallets: only approval and revocation are filled in, each once' USING ERRCODE = '55000';
    END IF;
    RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER arbiter_wallets_fill_once BEFORE UPDATE OR DELETE ON dispute.arbiter_wallets
    FOR EACH ROW EXECUTE FUNCTION dispute.arbiter_wallet_fill_once();

-- One row per staff signature (§6.2). A separate table, not columns on
-- dispute.decisions: a four-eyes ruling carries two signatures (the proposal,
-- kept on the case until approved, and the approval) on one decision row.
-- deadline is unix seconds exactly as signed, so the digest is recomputable.
CREATE TABLE dispute.decision_signatures (
    id                UUID PRIMARY KEY,
    case_id           UUID NOT NULL REFERENCES dispute.cases(id),
    action            SMALLINT NOT NULL CHECK (action IN (1, 2, 3)),  -- 1 decide · 2 approve · 3 appeal_decide
    signer_account    UUID NOT NULL,
    arbiter_wallet_id UUID NOT NULL REFERENCES dispute.arbiter_wallets(id),
    signer_address    TEXT NOT NULL CHECK (signer_address ~ '^0x[0-9a-f]{40}$'),
    outcome           SMALLINT NOT NULL CHECK (outcome IN (1, 2)),    -- 1 favor_buyer · 2 favor_seller
    amount            NUMERIC(78,0) NOT NULL CHECK (amount >= 0),
    currency          TEXT NOT NULL,
    evidence_hash     BYTEA NOT NULL CHECK (length(evidence_hash) = 32),
    nonce             NUMERIC(78,0) NOT NULL CHECK (nonce >= 0),
    deadline          BIGINT NOT NULL,
    typed_data_hash   BYTEA NOT NULL CHECK (length(typed_data_hash) = 32),
    signature         BYTEA NOT NULL CHECK (length(signature) = 65),
    signed_at         TIMESTAMPTZ NOT NULL,
    UNIQUE (signer_address, nonce)
);
CREATE INDEX idx_decision_signatures_case ON dispute.decision_signatures(case_id, signed_at);
CREATE INDEX idx_decision_signatures_wallet ON dispute.decision_signatures(arbiter_wallet_id);
CREATE TRIGGER decision_signatures_append_only BEFORE UPDATE OR DELETE ON dispute.decision_signatures
    FOR EACH ROW EXECUTE FUNCTION dispute.forbid_mutation();

-- ADR-036: admins read the registry and the signatures (addresses and hashes only).
CREATE OR REPLACE VIEW admin_read.arbiter_wallets AS
SELECT id, account_id, address, registered_at, approved_by, valid_from, revoked_by, revoked_at
  FROM dispute.arbiter_wallets;
CREATE OR REPLACE VIEW admin_read.decision_signatures AS
SELECT id, case_id, action, signer_account, arbiter_wallet_id, signer_address, outcome, amount, currency,
       typed_data_hash, signed_at
  FROM dispute.decision_signatures;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'admin_reader') THEN
    GRANT SELECT ON admin_read.arbiter_wallets, admin_read.decision_signatures TO admin_reader;
  END IF;
END $$;
