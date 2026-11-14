-- A redelivered Stripe invoice.payment_failed event records one row (ADR-048 §5).
CREATE UNIQUE INDEX uq_subtx_failed ON billing.subscription_transactions(provider, provider_txn_id)
    WHERE provider_txn_id IS NOT NULL AND kind = 'payment_failed';
