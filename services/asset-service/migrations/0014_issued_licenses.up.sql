-- ADR-050 D5: one license per paid order, granted with the entitlement on
-- payment.completed and revoked with it on escrow.refunded. The row is the
-- certificate: it snapshots what was licensed and on which terms, so later
-- edits of the asset or its licenses never change a granted license.
CREATE TABLE issued_licenses (
    code                 TEXT        PRIMARY KEY
        CHECK (code ~ '^PRV-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]$'),
    order_id             UUID        NOT NULL UNIQUE,
    asset_id             UUID        NOT NULL REFERENCES assets(id),
    asset_version        INTEGER     NOT NULL,
    content_hash         TEXT,
    buyer_id             UUID        NOT NULL,
    seller_id            UUID        NOT NULL,
    tier                 TEXT        NOT NULL CHECK (tier IN ('personal','commercial','extended')),
    -- extended only: the slots the buyer was promised (1 = exclusive)
    slots                SMALLINT    CHECK (slots BETWEEN 1 AND 10),
    project_name         TEXT        CHECK (char_length(project_name) BETWEEN 1 AND 120),
    attribution_required BOOLEAN     NOT NULL DEFAULT FALSE,
    -- NULL for an order placed without accepting terms (API callers before ADR-050)
    terms_version        TEXT,
    terms_accepted_at    TIMESTAMPTZ,
    -- exclusive only (D3): licenses still active on Prova when it was granted,
    -- {"personal": n, "commercial": n, "extended": n, "legacy": n}, and the
    -- seller's declaration about licenses granted outside Prova.
    prior_on_prova       JSONB,
    prior_declared       TEXT        CHECK (prior_declared IN ('none','some')),
    prior_note           TEXT        CHECK (char_length(prior_note) <= 500),
    issued_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    revoked_at           TIMESTAMPTZ,
    CONSTRAINT issued_licenses_slots_extended CHECK (slots IS NULL OR tier = 'extended'),
    CONSTRAINT issued_licenses_terms_pair CHECK ((terms_version IS NULL) = (terms_accepted_at IS NULL)),
    CONSTRAINT issued_licenses_exclusive_snapshot CHECK (
        (slots IS NOT DISTINCT FROM 1) = (prior_on_prova IS NOT NULL))
);
CREATE INDEX idx_issued_licenses_asset ON issued_licenses(asset_id, tier) WHERE revoked_at IS NULL;
CREATE INDEX idx_issued_licenses_buyer ON issued_licenses(buyer_id);
CREATE INDEX idx_issued_licenses_seller ON issued_licenses(seller_id);
