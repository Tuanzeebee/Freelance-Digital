-- Phase 5 (dispute-4, 5, 7): violation reports, freeze policy (D2), reporter strikes.
--   * dispute.assets / dispute.kyc_accounts: projections from asset.listed|delisted and
--     profile.kyc_reviewed (event-only, ADR-006 Q1). Only asset → seller and "KYC verified".
--   * violation_reports: guest reports wait for a one-time email link (only its SHA-256 is
--     stored); ip_hash is an HMAC of the client IP (independence check, never the raw IP).
--   * cases.frozen_*: freeze is a flag beside the status (ADR-006). frozen_until set = frozen
--     now; frozen_at set = was frozen once (a case freezes at most once, so a slow queue
--     cannot keep an asset locked by re-freezing it).
--   * awaiting_party: who AWAITING_INFO waits for.
--   * strikes: guests have no account; a guest's bad-faith strike keys on the email hash.

CREATE TABLE dispute.assets (
    asset_id   UUID PRIMARY KEY,
    seller_id  UUID NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_assets_seller ON dispute.assets(seller_id);

CREATE TABLE dispute.kyc_accounts (
    account_id  UUID PRIMARY KEY,
    verified    BOOLEAN NOT NULL,
    reviewed_at TIMESTAMPTZ NOT NULL
);

ALTER TABLE dispute.violation_reports
    ADD COLUMN ip_hash           BYTEA,
    ADD COLUMN verify_token_hash BYTEA,
    ADD COLUMN verify_expires_at TIMESTAMPTZ,
    ADD COLUMN bad_faith_at      TIMESTAMPTZ,
    ADD CONSTRAINT reports_token_complete CHECK ((verify_token_hash IS NULL) = (verify_expires_at IS NULL));
CREATE UNIQUE INDEX idx_reports_verify_token ON dispute.violation_reports(verify_token_hash)
    WHERE verify_token_hash IS NOT NULL;

ALTER TABLE dispute.cases
    ADD COLUMN frozen_at      TIMESTAMPTZ,
    ADD COLUMN frozen_until   TIMESTAMPTZ,
    ADD COLUMN freeze_reason  TEXT,
    ADD COLUMN escalated_at   TIMESTAMPTZ,
    ADD COLUMN awaiting_party TEXT CHECK (awaiting_party IN ('reporter','seller')),
    ADD CONSTRAINT cases_freeze_violation_only CHECK (frozen_at IS NULL OR kind = 'violation'),
    ADD CONSTRAINT cases_frozen_once CHECK (frozen_until IS NULL OR frozen_at IS NOT NULL);
CREATE INDEX idx_cases_frozen ON dispute.cases(frozen_until) WHERE frozen_until IS NOT NULL;

ALTER TABLE dispute.strikes
    ALTER COLUMN account_id DROP NOT NULL,
    ADD COLUMN email_hash BYTEA,
    ADD CONSTRAINT strikes_subject_known CHECK (account_id IS NOT NULL OR email_hash IS NOT NULL);
CREATE UNIQUE INDEX strikes_email_case_subject ON dispute.strikes(email_hash, case_id, subject)
    WHERE email_hash IS NOT NULL;
CREATE INDEX idx_strikes_email ON dispute.strikes(email_hash, expires_at);
