-- ADR-048 §4: plans, subscriptions, invoices, history, AI credit wallet and generations.
CREATE SCHEMA IF NOT EXISTS billing;

-- Plan configuration. Free has no subscription row: an account without a live subscription is on free.
CREATE TABLE billing.plans (
    code                TEXT PRIMARY KEY CHECK (code IN ('free','plus','pro')),
    price_vnd           BIGINT NOT NULL CHECK (price_vnd >= 0),
    intro_price_vnd     BIGINT CHECK (intro_price_vnd > 0),            -- plus only: first period, once per account
    period_days         INT    NOT NULL DEFAULT 30 CHECK (period_days > 0),
    project_limit       INT    CHECK (project_limit > 0),              -- NULL = unlimited
    overflow_grace_days INT    NOT NULL DEFAULT 7 CHECK (overflow_grace_days > 0), -- D18
    kyc_bonus_slots     INT    NOT NULL DEFAULT 0 CHECK (kyc_bonus_slots >= 0),
    profile_bonus_slots INT    NOT NULL DEFAULT 0 CHECK (profile_bonus_slots >= 0),
    period_credits      INT    NOT NULL CHECK (period_credits >= 0),
    stripe_price_id     TEXT,
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
INSERT INTO billing.plans (code, price_vnd, intro_price_vnd, project_limit, kyc_bonus_slots, profile_bonus_slots, period_credits) VALUES
    ('free', 0,      NULL,  3,    2, 1, 50),
    ('plus', 130000, 26000, 10,   0, 0, 300),   -- D15
    ('pro',  520000, NULL,  NULL, 0, 0, 800);   -- D15

-- Credit price of each AI action (D7). The web reads it through the API, never hardcodes it.
CREATE TABLE billing.ai_actions (
    code                 TEXT PRIMARY KEY,
    short_cost           INT NOT NULL CHECK (short_cost > 0),
    long_cost            INT NOT NULL CHECK (long_cost >= short_cost),
    long_threshold_chars INT NOT NULL CHECK (long_threshold_chars > 0),
    max_input_chars      INT NOT NULL CHECK (max_input_chars >= long_threshold_chars),
    enabled              BOOLEAN NOT NULL DEFAULT TRUE
);
INSERT INTO billing.ai_actions (code, short_cost, long_cost, long_threshold_chars, max_input_chars) VALUES
    ('job_brief_optimize',         10, 15, 1000, 8000),
    ('asset_description_optimize', 10, 15, 1000, 8000);

-- Projection of user-service accounts (KYC, profile) plus the once-per-account intro price.
CREATE TABLE billing.accounts (
    account_id         UUID PRIMARY KEY,
    kyc_verified       BOOLEAN NOT NULL DEFAULT FALSE,
    profile_complete   BOOLEAN NOT NULL DEFAULT FALSE,
    intro_used_at      TIMESTAMPTZ,
    stripe_customer_id TEXT UNIQUE,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE billing.subscriptions (
    id                     UUID PRIMARY KEY,
    account_id             UUID NOT NULL REFERENCES billing.accounts(account_id),
    plan_code              TEXT NOT NULL REFERENCES billing.plans(code) CHECK (plan_code <> 'free'),
    rail                   TEXT NOT NULL CHECK (rail IN ('vietqr','stripe')),
    status                 TEXT NOT NULL CHECK (status IN ('active','grace','expired')),
    current_period_start   TIMESTAMPTZ NOT NULL,
    current_period_end     TIMESTAMPTZ NOT NULL,
    grace_ends_at          TIMESTAMPTZ,
    renew                  BOOLEAN NOT NULL DEFAULT TRUE,
    reminded_at            TIMESTAMPTZ,
    stripe_subscription_id TEXT UNIQUE,
    created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (current_period_end > current_period_start)
);
CREATE INDEX idx_subscriptions_account ON billing.subscriptions(account_id);
-- At most one live subscription per account.
CREATE UNIQUE INDEX uq_subscriptions_live ON billing.subscriptions(account_id) WHERE status IN ('active','grace');
CREATE INDEX idx_subscriptions_period_end ON billing.subscriptions(current_period_end) WHERE status = 'active';
CREATE INDEX idx_subscriptions_grace_end  ON billing.subscriptions(grace_ends_at) WHERE status = 'grace';

-- One payment to collect (either rail). The amount is fixed when it is opened.
CREATE SEQUENCE billing.invoice_number_seq;
CREATE TABLE billing.invoices (
    id                UUID PRIMARY KEY,
    number            TEXT NOT NULL UNIQUE,
    account_id        UUID NOT NULL REFERENCES billing.accounts(account_id),
    subscription_id   UUID REFERENCES billing.subscriptions(id),
    idempotency_key   TEXT NOT NULL,
    kind              TEXT NOT NULL CHECK (kind IN ('new','renewal','upgrade')),
    plan_code         TEXT NOT NULL REFERENCES billing.plans(code),
    rail              TEXT NOT NULL CHECK (rail IN ('vietqr','stripe')),
    amount_vnd        BIGINT NOT NULL CHECK (amount_vnd > 0),
    is_intro          BOOLEAN NOT NULL DEFAULT FALSE,
    payment_code      TEXT UNIQUE,
    stripe_session_id TEXT UNIQUE,
    stripe_invoice_id TEXT UNIQUE,
    status            TEXT NOT NULL CHECK (status IN ('open','paid','expired','void')),
    expires_at        TIMESTAMPTZ NOT NULL,
    paid_at           TIMESTAMPTZ,
    buyer_name        TEXT,
    buyer_tax_code    TEXT,
    buyer_address     TEXT,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX uq_invoices_idempotency ON billing.invoices(account_id, idempotency_key);
-- At most one open invoice per account; opening a new one voids the old one in the same transaction.
CREATE UNIQUE INDEX uq_invoices_open ON billing.invoices(account_id) WHERE status = 'open';
CREATE INDEX idx_invoices_account ON billing.invoices(account_id, created_at DESC);
CREATE INDEX idx_invoices_subscription ON billing.invoices(subscription_id);
CREATE INDEX idx_invoices_plan ON billing.invoices(plan_code);
CREATE INDEX idx_invoices_expires ON billing.invoices(expires_at) WHERE status = 'open';

-- Payment and plan-change history (append-only; audit and the Subscription History screen).
CREATE TABLE billing.subscription_transactions (
    id              BIGSERIAL PRIMARY KEY,
    account_id      UUID NOT NULL,
    subscription_id UUID REFERENCES billing.subscriptions(id),
    invoice_id      UUID REFERENCES billing.invoices(id),
    kind            TEXT NOT NULL CHECK (kind IN (
                      'payment_received','payment_mismatch','payment_failed','refunded',
                      'activated','renewed','upgraded','renew_off','renew_on','grace_started','expired',
                      'mismatch_resolved')),
    provider        TEXT,
    provider_txn_id TEXT,
    amount_vnd      BIGINT,
    plan_from       TEXT,
    plan_to         TEXT,
    actor           TEXT NOT NULL CHECK (actor IN ('user','system','provider_webhook','admin')),
    note            TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
-- One processing per bank transaction / Stripe event: a redelivery hits this index and does nothing.
CREATE UNIQUE INDEX uq_subtx_provider ON billing.subscription_transactions(provider, provider_txn_id)
    WHERE provider_txn_id IS NOT NULL AND kind = 'payment_received';
CREATE INDEX idx_subtx_account ON billing.subscription_transactions(account_id, created_at DESC);
CREATE INDEX idx_subtx_subscription ON billing.subscription_transactions(subscription_id);
CREATE INDEX idx_subtx_invoice ON billing.subscription_transactions(invoice_id);

CREATE TABLE billing.credit_wallets (
    account_id     UUID PRIMARY KEY REFERENCES billing.accounts(account_id),
    balance        INT NOT NULL CHECK (balance >= 0),          -- spendable, excludes held
    held           INT NOT NULL DEFAULT 0 CHECK (held >= 0),
    period_granted INT NOT NULL CHECK (period_granted >= 0),
    period_used    INT NOT NULL DEFAULT 0 CHECK (period_used >= 0),
    period_start   TIMESTAMPTZ NOT NULL,
    period_end     TIMESTAMPTZ NOT NULL,
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (period_end > period_start)
);
CREATE INDEX idx_wallets_period_end ON billing.credit_wallets(period_end);

CREATE TABLE billing.ai_generations (
    id              UUID PRIMARY KEY,
    account_id      UUID NOT NULL REFERENCES billing.accounts(account_id),
    idempotency_key TEXT NOT NULL,
    action          TEXT NOT NULL REFERENCES billing.ai_actions(code),
    cost            INT  NOT NULL CHECK (cost > 0),
    input_hash      BYTEA NOT NULL,
    status          TEXT NOT NULL CHECK (status IN ('pending','succeeded','failed')),
    output          TEXT,
    error_code      TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    finished_at     TIMESTAMPTZ,
    UNIQUE (account_id, idempotency_key)
);
CREATE INDEX idx_generations_action ON billing.ai_generations(action);
CREATE INDEX idx_generations_pending ON billing.ai_generations(created_at) WHERE status = 'pending';
CREATE INDEX idx_generations_output ON billing.ai_generations(finished_at) WHERE output IS NOT NULL;

-- Append-only credit ledger; amount is the change of balance (hold negative, release/grant positive).
CREATE TABLE billing.credit_transactions (
    id            BIGSERIAL PRIMARY KEY,
    account_id    UUID NOT NULL REFERENCES billing.accounts(account_id),
    kind          TEXT NOT NULL CHECK (kind IN ('grant','hold','commit','release','expire','adjust')),
    amount        INT  NOT NULL,
    generation_id UUID REFERENCES billing.ai_generations(id),
    reason        TEXT,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_credit_tx_account ON billing.credit_transactions(account_id, created_at DESC);
-- One hold and one commit/release per generation.
CREATE UNIQUE INDEX uq_credit_tx_generation ON billing.credit_transactions(generation_id, kind)
    WHERE generation_id IS NOT NULL;

-- Version of billing.entitlement.changed; consumers ignore anything older than what they hold.
CREATE SEQUENCE billing.entitlement_version_seq;

-- Transactional outbox (same shape as job.outbox); the relay publishes after commit.
CREATE TABLE billing.outbox (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    seq          BIGSERIAL NOT NULL UNIQUE,
    exchange     TEXT NOT NULL,
    routing_key  TEXT NOT NULL,
    payload      JSONB NOT NULL,
    attempts     INT NOT NULL DEFAULT 0,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    published_at TIMESTAMPTZ
);
CREATE INDEX idx_billing_outbox_pending ON billing.outbox(seq) WHERE published_at IS NULL;
