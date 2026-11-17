-- ADR-053 / ADR-038 D8 (01_DESIGN §8): a buyer may claim within POST_RELEASE_CLAIM_DAYS after
-- an order COMPLETED. One claim per order, ever (the PK). Money comes only from the holdback.
CREATE TABLE escrow.post_release_claims (
    order_id         UUID PRIMARY KEY REFERENCES escrow.orders(id),
    currency         TEXT NOT NULL CHECK (currency IN ('VND','AVAX_WEI')),
    requested_amount NUMERIC(78,0) NOT NULL CHECK (requested_amount > 0),
    approved_amount  NUMERIC(78,0) CHECK (approved_amount >= 0),
    category         TEXT NOT NULL,
    reason           TEXT NOT NULL,
    status           TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','UPHELD','REJECTED','WITHDRAWN')),
    created_at       TIMESTAMPTZ NOT NULL,
    resolved_at      TIMESTAMPTZ,
    CHECK ((status = 'OPEN') = (resolved_at IS NULL))
);
CREATE INDEX idx_post_release_claims_status ON escrow.post_release_claims(status);

ALTER TABLE escrow.refunds DROP CONSTRAINT refunds_reason_check;
ALTER TABLE escrow.refunds ADD CONSTRAINT refunds_reason_check CHECK (reason IN ('amount_mismatch','wrong_sender',
    'late_payment','duplicate_payment','unmatched','dispute_buyer','clawback','license_unavailable',
    'post_release_claim'));

-- No reason text: it can hold personal details; staff read it on the dispute case (ADR-036 D4).
CREATE OR REPLACE VIEW admin_read.post_release_claims AS
SELECT order_id, currency, requested_amount, approved_amount, category, status, created_at, resolved_at
  FROM escrow.post_release_claims;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'admin_reader') THEN
    GRANT SELECT ON admin_read.post_release_claims TO admin_reader;
  END IF;
END $$;
