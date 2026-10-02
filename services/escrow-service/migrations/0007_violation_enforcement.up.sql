-- Module 06 Phase 6 (ADR-006): a violation enforced on an asset reaches its orders.
--   * violation_actions: one action per (violation case, order). A redelivered
--     violation.enforced never disputes or claws back the same order twice.
--     A held holdback is pinned at enforcement (clawback_pending: never
--     released) and clawed back only when the appeal window ends
--     (violation.closed → clawed_back, or clawback_skipped if nothing is left).
--   * seller_risk: M05 D5b — a seller with enforced violations keeps a higher
--     holdback on new orders (seller.risk_tier_raised). Tier only ever rises here;
--     an appeal that revokes strikes lowers it (Phase 8).
CREATE TABLE escrow.violation_actions (
    case_id    UUID NOT NULL,
    order_id   UUID NOT NULL REFERENCES escrow.orders(id),
    action     TEXT NOT NULL CHECK (action IN ('disputed','clawback_pending','clawed_back','clawback_skipped')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (case_id, order_id)
);
CREATE INDEX idx_violation_actions_order ON escrow.violation_actions(order_id);
CREATE INDEX idx_violation_actions_pending ON escrow.violation_actions(order_id) WHERE action = 'clawback_pending';

CREATE TABLE escrow.seller_risk (
    seller_id  UUID PRIMARY KEY,
    tier       SMALLINT NOT NULL CHECK (tier >= 0),
    case_id    UUID,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
