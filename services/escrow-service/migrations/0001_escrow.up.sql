-- Module 05 Escrow & Transactions — dual-rail (ADR-004).
--
-- Ghi chú:
--   * Schema riêng `escrow`; không FK sang bảng service khác (buyer/seller/asset chỉ là UUID).
--   * Tiền: NUMERIC(78,0) + currency (VND | AVAX_WEI) — cấm float (ADR-004 P3).
--   * order_events và ledger_entries là append-only (trigger chặn UPDATE/DELETE).
--   * Ledger kép: mọi txn_group phải cân (SUM = 0 theo từng currency) lúc COMMIT.
--   * payouts / holdbacks / payout_accounts thêm ở migration Phase 5.

CREATE SCHEMA IF NOT EXISTS escrow;

CREATE FUNCTION escrow.forbid_mutation() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION '% is append-only', TG_TABLE_NAME USING ERRCODE = '55000';
END $$ LANGUAGE plpgsql;

-- Offer projection from asset.listed / price_changed / delisted (fdasmart.events).
CREATE TABLE escrow.offers (
    asset_id           UUID PRIMARY KEY,
    seller_id          UUID NOT NULL,
    asset_version      INTEGER NOT NULL,
    title              TEXT NOT NULL DEFAULT '',
    price_vnd          NUMERIC(78,0) CHECK (price_vnd > 0),
    price_avax_wei     NUMERIC(78,0) CHECK (price_avax_wei > 0),
    verification_level TEXT NOT NULL DEFAULT 'none',
    listed             BOOLEAN NOT NULL,
    occurred_at        TIMESTAMPTZ NOT NULL,
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Claim window = f(verification_level) — research parameter (spec §4.4, ADR-004 P11).
CREATE TABLE escrow.claim_window_policy (
    verification_level TEXT PRIMARY KEY,
    claim_window_days  SMALLINT NOT NULL CHECK (claim_window_days >= 0),
    holdback_bps       INTEGER NOT NULL CHECK (holdback_bps BETWEEN 0 AND 10000),
    holdback_days      SMALLINT NOT NULL CHECK (holdback_days >= 0),
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
INSERT INTO escrow.claim_window_policy (verification_level, claim_window_days, holdback_bps, holdback_days) VALUES
    ('none', 7, 1000, 30),
    ('static_checked', 5, 1000, 30),
    ('functionally_verified', 3, 1000, 30);

CREATE TABLE escrow.orders (
    id                   UUID PRIMARY KEY,
    order_code           TEXT NOT NULL UNIQUE,
    buyer_id             UUID NOT NULL,
    seller_id            UUID NOT NULL,
    asset_id             UUID NOT NULL,
    asset_version        INTEGER NOT NULL,
    payment_rail         TEXT NOT NULL CHECK (payment_rail IN ('FIAT_QR','ONCHAIN_WALLET')),
    currency             TEXT NOT NULL CHECK (currency IN ('VND','AVAX_WEI')),
    -- money snapshot at creation; never re-read from the offer afterwards
    amount               NUMERIC(78,0) NOT NULL CHECK (amount > 0),
    platform_fee         NUMERIC(78,0) NOT NULL CHECK (platform_fee >= 0),
    holdback_amount      NUMERIC(78,0) NOT NULL CHECK (holdback_amount >= 0),
    seller_net           NUMERIC(78,0) NOT NULL,
    -- wallet rail only
    payer_wallet         TEXT,
    chain_id             BIGINT,
    destination          TEXT,
    chain_ref            BYTEA UNIQUE,
    -- escrow policy snapshot
    verification_level   TEXT NOT NULL,
    claim_window_days    SMALLINT NOT NULL,
    holdback_days        SMALLINT NOT NULL,
    status               TEXT NOT NULL CHECK (status IN ('AWAITING_PAYMENT','CLAIM_WINDOW','DISPUTED',
                             'COMPLETED','REFUND_PENDING','REFUNDED','EXPIRED','CANCELLED')),
    payment_expires_at   TIMESTAMPTZ NOT NULL,
    funded_at            TIMESTAMPTZ,
    claim_window_ends_at TIMESTAMPTZ,
    completed_at         TIMESTAMPTZ,
    dispute_reason       TEXT,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (seller_id <> buyer_id),
    CHECK (seller_net = amount - platform_fee),
    CHECK (holdback_amount <= seller_net),
    CHECK (
        (payment_rail = 'FIAT_QR' AND currency = 'VND'
         AND payer_wallet IS NULL AND chain_id IS NULL AND destination IS NULL AND chain_ref IS NULL)
        OR
        (payment_rail = 'ONCHAIN_WALLET' AND currency = 'AVAX_WEI'
         AND payer_wallet IS NOT NULL AND chain_id IS NOT NULL AND destination IS NOT NULL
         -- explicit IS NOT NULL: octet_length(NULL) is NULL, and a NULL CHECK passes
         AND chain_ref IS NOT NULL AND octet_length(chain_ref) = 32))
);
CREATE INDEX idx_orders_buyer ON escrow.orders(buyer_id, created_at DESC);
CREATE INDEX idx_orders_seller ON escrow.orders(seller_id, created_at DESC);
CREATE INDEX idx_orders_asset ON escrow.orders(asset_id);
CREATE INDEX idx_orders_awaiting ON escrow.orders(payment_expires_at) WHERE status = 'AWAITING_PAYMENT';
CREATE INDEX idx_orders_claim_window ON escrow.orders(claim_window_ends_at) WHERE status = 'CLAIM_WINDOW';
-- one open order per (buyer, asset): makes POST /orders idempotent (ADR-004 P9)
CREATE UNIQUE INDEX uq_orders_open ON escrow.orders(buyer_id, asset_id) WHERE status = 'AWAITING_PAYMENT';

-- Money IN: one row per bank transfer / chain tx received.
CREATE TABLE escrow.payments (
    id                UUID PRIMARY KEY,
    order_id          UUID REFERENCES escrow.orders(id),   -- NULL when unmatched
    provider          TEXT NOT NULL,                       -- 'sandbox' | 'fuji' | ...
    provider_txn_id   TEXT NOT NULL,                       -- bank txn id | tx hash
    payment_rail      TEXT NOT NULL CHECK (payment_rail IN ('FIAT_QR','ONCHAIN_WALLET')),
    currency          TEXT NOT NULL CHECK (currency IN ('VND','AVAX_WEI')),
    amount            NUMERIC(78,0) NOT NULL CHECK (amount > 0),
    description_raw   TEXT,
    payer_account_enc BYTEA,                               -- AES-256-GCM, needed for refunds
    payer_name_enc    BYTEA,
    payer_wallet      TEXT,                                -- public address, not PII-encrypted
    received_at       TIMESTAMPTZ NOT NULL,
    match_status      TEXT NOT NULL CHECK (match_status IN ('matched','amount_mismatch','wrong_sender',
                          'late_accepted','late_after_expiry','duplicate_for_order','unmatched')),
    raw_payload_hash  BYTEA NOT NULL,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (provider, provider_txn_id)
);
CREATE INDEX idx_payments_order ON escrow.payments(order_id);
CREATE INDEX idx_payments_unmatched ON escrow.payments(created_at) WHERE match_status = 'unmatched';

-- Refunds always go back to the source payment (spec §6.3).
CREATE TABLE escrow.refunds (
    id           UUID PRIMARY KEY,
    order_id     UUID REFERENCES escrow.orders(id),
    payment_id   UUID NOT NULL REFERENCES escrow.payments(id),
    currency     TEXT NOT NULL CHECK (currency IN ('VND','AVAX_WEI')),
    amount       NUMERIC(78,0) NOT NULL CHECK (amount > 0),
    reason       TEXT NOT NULL CHECK (reason IN ('amount_mismatch','wrong_sender','late_payment',
                     'duplicate_payment','unmatched','dispute_buyer')),
    status       TEXT NOT NULL DEFAULT 'REQUESTED' CHECK (status IN ('REQUESTED','REFUNDED','FAILED')),
    method       TEXT NOT NULL DEFAULT 'manual' CHECK (method IN ('manual')),
    executed_by  UUID,
    executed_ref TEXT,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    executed_at  TIMESTAMPTZ
);
CREATE INDEX idx_refunds_order ON escrow.refunds(order_id);
CREATE INDEX idx_refunds_payment ON escrow.refunds(payment_id);
CREATE INDEX idx_refunds_open ON escrow.refunds(created_at) WHERE status = 'REQUESTED';

-- Double-entry ledger (internal only — never exposed as a user "balance").
-- amount > 0 = debit, < 0 = credit.
CREATE TABLE escrow.ledger_entries (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    txn_group  UUID NOT NULL,
    order_id   UUID REFERENCES escrow.orders(id),
    account    TEXT NOT NULL CHECK (account IN ('bank_clearing','chain_clearing','escrow_liability',
                   'seller_payable','platform_revenue','holdback_liability','buyer_refundable',
                   'reserve_fund','unmatched_funds')),
    currency   TEXT NOT NULL CHECK (currency IN ('VND','AVAX_WEI')),
    amount     NUMERIC(78,0) NOT NULL CHECK (amount <> 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_ledger_txn ON escrow.ledger_entries(txn_group);
CREATE INDEX idx_ledger_order ON escrow.ledger_entries(order_id);

CREATE FUNCTION escrow.ledger_check_balanced() RETURNS trigger AS $$
BEGIN
    IF EXISTS (SELECT 1 FROM escrow.ledger_entries
               WHERE txn_group = NEW.txn_group
               GROUP BY currency HAVING SUM(amount) <> 0) THEN
        RAISE EXCEPTION 'ledger txn_group % is unbalanced', NEW.txn_group USING ERRCODE = '23514';
    END IF;
    RETURN NULL;
END $$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER ledger_balanced
    AFTER INSERT ON escrow.ledger_entries
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION escrow.ledger_check_balanced();
CREATE TRIGGER ledger_append_only BEFORE UPDATE OR DELETE ON escrow.ledger_entries
    FOR EACH ROW EXECUTE FUNCTION escrow.forbid_mutation();

-- Append-only event log: timeline + hash chain (source for anchoring, Phase 6).
CREATE TABLE escrow.order_events (
    id            UUID PRIMARY KEY,
    order_id      UUID NOT NULL REFERENCES escrow.orders(id),
    seq           INTEGER NOT NULL CHECK (seq > 0),
    from_status   TEXT,
    to_status     TEXT NOT NULL,
    actor         TEXT NOT NULL CHECK (actor IN ('buyer','seller','system','provider_webhook',
                      'chain_verifier','admin')),
    evidence_hash BYTEA,
    event_hash    BYTEA NOT NULL,
    created_at    TIMESTAMPTZ NOT NULL,
    UNIQUE (order_id, seq)
);
CREATE TRIGGER order_events_append_only BEFORE UPDATE OR DELETE ON escrow.order_events
    FOR EACH ROW EXECUTE FUNCTION escrow.forbid_mutation();

-- Transactional outbox. seq preserves insertion order: rows written in one
-- transaction share created_at (NOW() is the transaction start time).
CREATE TABLE escrow.outbox (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    seq          BIGSERIAL NOT NULL,
    exchange     TEXT NOT NULL,
    routing_key  TEXT NOT NULL,
    payload      JSONB NOT NULL,
    attempts     INTEGER NOT NULL DEFAULT 0,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    published_at TIMESTAMPTZ
);
CREATE INDEX idx_escrow_outbox_pending ON escrow.outbox(seq) WHERE published_at IS NULL;
