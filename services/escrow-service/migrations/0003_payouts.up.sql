-- Module 05 Phase 5 — money OUT: seller payout accounts, payouts, holdbacks,
-- refund caps, PII access audit (ADR-004 phụ lục Phase 5).
--
-- Payouts and refunds are executed by an admin by hand in v1 (P8): nothing
-- here holds a private key or talks to a bank.

-- Where a seller is paid: BANK for VND orders, EVM for AVAX orders. One active
-- account per (seller, kind); replacing one soft-deletes the old row so paid
-- payouts keep pointing at the account they were paid to.
CREATE TABLE escrow.payout_accounts (
    id                   UUID PRIMARY KEY,
    seller_id            UUID NOT NULL,
    kind                 TEXT NOT NULL CHECK (kind IN ('BANK','EVM')),
    bank_bin             TEXT,
    account_number_enc   BYTEA,                 -- AES-256-GCM (ESCROW_DATA_KEY); never logged or evented
    account_number_last4 TEXT,
    account_name         TEXT,
    wallet_address       TEXT,                  -- public address, lowercase
    created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at           TIMESTAMPTZ,
    CHECK (
        (kind = 'BANK' AND bank_bin IS NOT NULL AND account_number_enc IS NOT NULL
         AND account_number_last4 IS NOT NULL AND account_name IS NOT NULL AND wallet_address IS NULL)
        OR
        (kind = 'EVM' AND wallet_address IS NOT NULL
         AND bank_bin IS NULL AND account_number_enc IS NULL AND account_number_last4 IS NULL))
);
CREATE UNIQUE INDEX uq_payout_accounts_active ON escrow.payout_accounts(seller_id, kind) WHERE deleted_at IS NULL;

-- One payout per (order, kind): 'main' at completion, 'holdback' on release.
CREATE TABLE escrow.payouts (
    id           UUID PRIMARY KEY,
    order_id     UUID NOT NULL REFERENCES escrow.orders(id),
    kind         TEXT NOT NULL CHECK (kind IN ('main','holdback')),
    seller_id    UUID NOT NULL,
    currency     TEXT NOT NULL CHECK (currency IN ('VND','AVAX_WEI')),
    amount       NUMERIC(78,0) NOT NULL CHECK (amount > 0),
    status       TEXT NOT NULL DEFAULT 'SCHEDULED' CHECK (status IN ('SCHEDULED','PAID')),
    account_id   UUID REFERENCES escrow.payout_accounts(id),   -- the account it was paid to
    executed_by  UUID,
    executed_ref TEXT,                                          -- bank txn id | tx hash
    executed_at  TIMESTAMPTZ,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (order_id, kind),
    CHECK ((status = 'PAID') = (executed_at IS NOT NULL AND account_id IS NOT NULL AND executed_ref IS NOT NULL))
);
CREATE INDEX idx_payouts_seller ON escrow.payouts(seller_id, created_at DESC);
CREATE INDEX idx_payouts_account ON escrow.payouts(account_id);
CREATE INDEX idx_payouts_open ON escrow.payouts(created_at) WHERE status = 'SCHEDULED';

-- Holdback kept after completion (spec §6.4). amount is what is still held:
-- a clawback takes from it first, the release pays out what remains.
CREATE TABLE escrow.holdbacks (
    order_id           UUID PRIMARY KEY REFERENCES escrow.orders(id),
    currency           TEXT NOT NULL CHECK (currency IN ('VND','AVAX_WEI')),
    amount             NUMERIC(78,0) NOT NULL CHECK (amount >= 0),
    clawed_amount      NUMERIC(78,0) NOT NULL DEFAULT 0 CHECK (clawed_amount >= 0),
    status             TEXT NOT NULL DEFAULT 'HELD' CHECK (status IN ('HELD','RELEASED','CLAWED_BACK')),
    release_at         TIMESTAMPTZ NOT NULL,
    released_payout_id UUID REFERENCES escrow.payouts(id)
);
CREATE INDEX idx_holdbacks_due ON escrow.holdbacks(release_at) WHERE status = 'HELD';
CREATE INDEX idx_holdbacks_payout ON escrow.holdbacks(released_payout_id);

-- Clawback: a late claim / bank recall on a COMPLETED order, refunded to the source payment.
ALTER TABLE escrow.refunds DROP CONSTRAINT refunds_reason_check;
ALTER TABLE escrow.refunds ADD CONSTRAINT refunds_reason_check CHECK (reason IN ('amount_mismatch','wrong_sender',
    'late_payment','duplicate_payment','unmatched','dispute_buyer','clawback'));

-- A payment can never be refunded beyond what it brought in (spec §6.3, test 15).
CREATE FUNCTION escrow.refunds_within_payment() RETURNS trigger AS $$
BEGIN
    -- serialize refunds of one payment so two concurrent inserts cannot both pass
    PERFORM 1 FROM escrow.payments WHERE id = NEW.payment_id FOR UPDATE;
    IF (SELECT coalesce(sum(amount), 0) FROM escrow.refunds
        WHERE payment_id = NEW.payment_id AND status <> 'FAILED')
       > (SELECT amount FROM escrow.payments WHERE id = NEW.payment_id) THEN
        RAISE EXCEPTION 'refunds exceed payment %', NEW.payment_id
            USING ERRCODE = '23514', CONSTRAINT = 'refunds_within_payment';
    END IF;
    RETURN NULL;
END $$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER refunds_within_payment
    AFTER INSERT ON escrow.refunds
    FOR EACH ROW EXECUTE FUNCTION escrow.refunds_within_payment();

-- Who saw decrypted bank data, and for what (spec §5.2: plaintext only to execute + audited).
CREATE TABLE escrow.pii_access_log (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    admin_id   UUID NOT NULL,
    subject    TEXT NOT NULL CHECK (subject IN ('payout','refund')),
    subject_id UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_pii_access_subject ON escrow.pii_access_log(subject, subject_id);
CREATE TRIGGER pii_access_log_append_only BEFORE UPDATE OR DELETE ON escrow.pii_access_log
    FOR EACH ROW EXECUTE FUNCTION escrow.forbid_mutation();
