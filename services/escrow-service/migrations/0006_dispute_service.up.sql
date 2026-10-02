-- Module 06 integration (ADR-006 Q3/Q6): dispute-service decides, escrow applies.
--   * actor 'dispute_service' on order_events (dispute.resolved / dispute.withdrawn consumers).
--   * research_dataset: a withdrawn dispute (DISPUTED → CLAIM_WINDOW) is outcome 'withdrawn'.
ALTER TABLE escrow.order_events DROP CONSTRAINT order_events_actor_check;
ALTER TABLE escrow.order_events ADD CONSTRAINT order_events_actor_check CHECK (actor IN ('buyer','seller','system',
    'provider_webhook','chain_verifier','admin','dispute_service'));

-- Research dataset (spec §4.4, §10, test 26): one row per order that was paid,
-- for the verification-escrow substitution experiments. No account, asset or
-- payment identifiers: order_ref is a one-way hash, amounts are buckets and
-- time is coarsened to the month.
CREATE OR REPLACE VIEW escrow.research_dataset WITH (security_barrier) AS
SELECT
    encode(sha256(convert_to(o.id::text, 'UTF8')), 'hex')           AS order_ref,
    o.payment_rail,
    o.currency,
    o.verification_level,
    o.claim_window_days,
    o.holdback_days,
    CASE
        WHEN o.currency = 'VND' THEN CASE
            WHEN o.amount < 100000   THEN 'vnd_lt_100k'
            WHEN o.amount < 500000   THEN 'vnd_100k_500k'
            WHEN o.amount < 2000000  THEN 'vnd_500k_2m'
            ELSE 'vnd_ge_2m' END
        ELSE CASE
            WHEN o.amount < 10000000000000000   THEN 'avax_lt_0.01'
            WHEN o.amount < 100000000000000000  THEN 'avax_0.01_0.1'
            WHEN o.amount < 1000000000000000000 THEN 'avax_0.1_1'
            ELSE 'avax_ge_1' END
    END                                                              AS amount_bucket,
    to_char(date_trunc('month', o.funded_at), 'YYYY-MM')             AS funded_month,
    o.status                                                         AS final_status,
    d.created_at IS NOT NULL                                         AS disputed,
    CASE r.to_status WHEN 'COMPLETED' THEN 'favor_seller'
                     WHEN 'REFUND_PENDING' THEN 'favor_buyer'
                     WHEN 'CLAIM_WINDOW' THEN 'withdrawn' END        AS dispute_outcome,
    round((extract(epoch FROM d.created_at - o.funded_at) / 3600)::numeric, 1) AS hours_to_dispute,
    round((extract(epoch FROM o.completed_at - o.funded_at) / 3600)::numeric, 1) AS hours_to_complete,
    c.actor                                                          AS completed_by,  -- buyer (confirmed) | system (window ended) | admin | dispute_service
    EXISTS (SELECT 1 FROM escrow.payments p WHERE p.order_id = o.id AND p.match_status = 'late_accepted') AS late_payment,
    (SELECT count(*) FROM escrow.payments p WHERE p.order_id = o.id
        AND p.match_status IN ('amount_mismatch', 'wrong_sender', 'duplicate_for_order')) AS payment_errors,
    EXISTS (SELECT 1 FROM escrow.refunds f WHERE f.order_id = o.id AND f.reason = 'clawback') AS clawed_back
FROM escrow.orders o
LEFT JOIN LATERAL (SELECT created_at FROM escrow.order_events
                   WHERE order_id = o.id AND to_status = 'DISPUTED' ORDER BY seq LIMIT 1) d ON true
LEFT JOIN LATERAL (SELECT to_status FROM escrow.order_events
                   WHERE order_id = o.id AND from_status = 'DISPUTED' ORDER BY seq LIMIT 1) r ON true
LEFT JOIN LATERAL (SELECT actor FROM escrow.order_events
                   WHERE order_id = o.id AND to_status = 'COMPLETED' ORDER BY seq LIMIT 1) c ON true
WHERE o.funded_at IS NOT NULL;
