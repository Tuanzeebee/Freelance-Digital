-- ADR-038 D3–D5 (docs/escrow/01_DESIGN.md §4.3, §4.6): payouts and refunds
-- executed through an EscrowProvider. No real money: the only implemented
-- provider is the sandbox; "licensed" is a stub until a licensed custodian.

-- One command per attempt to move money for a payout or a refund. command_id
-- is generated once and sent with every Execute and Lookup (idempotency key).
CREATE TABLE escrow.provider_commands (
    command_id      UUID PRIMARY KEY,
    payout_id       UUID REFERENCES escrow.payouts(id),
    refund_id       UUID REFERENCES escrow.refunds(id),
    provider        TEXT NOT NULL CHECK (provider IN ('sandbox', 'licensed')),
    status          TEXT NOT NULL CHECK (status IN ('PENDING', 'IN_FLIGHT', 'UNKNOWN', 'SUCCEEDED', 'FAILED', 'NEEDS_ADMIN')),
    provider_ref    TEXT CHECK (length(provider_ref) <= 64),
    last_error      TEXT CHECK (length(last_error) <= 200), -- short code, never personal data
    sends           SMALLINT NOT NULL DEFAULT 0 CHECK (sends >= 0),
    lookups         SMALLINT NOT NULL DEFAULT 0 CHECK (lookups >= 0),
    lease_until     TIMESTAMPTZ,
    next_attempt_at TIMESTAMPTZ NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL,
    updated_at      TIMESTAMPTZ NOT NULL,
    CHECK ((payout_id IS NULL) <> (refund_id IS NULL)),
    CHECK ((status = 'IN_FLIGHT') = (lease_until IS NOT NULL))
);
-- at most one command that is not FAILED per payout / refund
CREATE UNIQUE INDEX uq_provider_cmd_payout ON escrow.provider_commands(payout_id) WHERE status <> 'FAILED';
CREATE UNIQUE INDEX uq_provider_cmd_refund ON escrow.provider_commands(refund_id) WHERE status <> 'FAILED';
CREATE INDEX idx_provider_cmd_payout ON escrow.provider_commands(payout_id);
CREATE INDEX idx_provider_cmd_refund ON escrow.provider_commands(refund_id);
CREATE INDEX idx_provider_cmd_due   ON escrow.provider_commands(next_attempt_at) WHERE status IN ('PENDING', 'UNKNOWN');
CREATE INDEX idx_provider_cmd_lease ON escrow.provider_commands(lease_until)     WHERE status = 'IN_FLIGHT';

-- The sandbox provider's own books: what it "executed". At most one row per
-- command_id, which is how a resent command is answered without moving twice.
CREATE TABLE escrow.sandbox_operations (
    command_id   UUID PRIMARY KEY,
    kind         TEXT NOT NULL CHECK (kind IN ('payout', 'refund')),
    currency     TEXT NOT NULL CHECK (currency = 'VND'),
    amount       NUMERIC(78,0) NOT NULL CHECK (amount > 0),
    provider_ref TEXT NOT NULL UNIQUE CHECK (length(provider_ref) <= 64),
    executed_at  TIMESTAMPTZ NOT NULL
);

-- Fault injection (POST /dev/faults, development/test only): the next
-- `remaining` calls of `kind` behave as `mode`. In the DB because
-- escrow-service and escrow-worker are separate processes.
CREATE TABLE escrow.sandbox_faults (
    kind       TEXT PRIMARY KEY CHECK (kind IN ('payout', 'refund')),
    mode       TEXT NOT NULL CHECK (mode IN ('ok', 'timeout_then_success', 'timeout_then_not_done', 'error_5xx', 'reject_4xx', 'latency')),
    remaining  INTEGER NOT NULL CHECK (remaining >= 0),
    latency_ms INTEGER NOT NULL DEFAULT 0 CHECK (latency_ms BETWEEN 0 AND 10000),
    updated_at TIMESTAMPTZ NOT NULL
);
