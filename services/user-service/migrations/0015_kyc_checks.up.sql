-- ADR-033 phase 2: live selfie with a one-time code, automatic checks for the
-- reviewer, one document per account, and cleanup of what nobody reviewed.

ALTER TABLE kyc_submissions
    ADD COLUMN IF NOT EXISTS challenge_code    TEXT,        -- the code the selfie must show
    ADD COLUMN IF NOT EXISTS review_data       BYTEA,       -- AES-GCM: what was declared and read; cleared at review
    ADD COLUMN IF NOT EXISTS doc_number_hmac   TEXT,        -- never the number itself
    ADD COLUMN IF NOT EXISTS flags             TEXT[] NOT NULL DEFAULT '{}',
    ADD COLUMN IF NOT EXISTS images_deleted_at TIMESTAMPTZ;

ALTER TABLE kyc_submissions DROP CONSTRAINT IF EXISTS kyc_submissions_reject_code_check;
ALTER TABLE kyc_submissions ADD CONSTRAINT kyc_submissions_reject_code_check
    CHECK (reject_code IN ('blurry','doc_expired','doc_invalid','selfie_mismatch','suspected_fake','other','expired'));

-- Reviewed rows need no images: the sweep only has to find failed deletions.
CREATE INDEX IF NOT EXISTS idx_kyc_undeleted ON kyc_submissions(reviewed_at)
    WHERE images_deleted_at IS NULL AND status IN ('approved','rejected');
CREATE INDEX IF NOT EXISTS idx_kyc_doc_number ON kyc_submissions(doc_number_hmac) WHERE doc_number_hmac IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_kyc_front_hash ON kyc_submissions((doc_hashes->>'front'));
CREATE INDEX IF NOT EXISTS idx_kyc_back_hash ON kyc_submissions((doc_hashes->>'back'));

-- A document number belongs to one account. Same-account re-verification keeps the row.
CREATE TABLE IF NOT EXISTS kyc_doc_numbers (
    doc_number_hmac TEXT PRIMARY KEY,
    profile_id      UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    claimed_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_kyc_doc_numbers_profile ON kyc_doc_numbers(profile_id);

CREATE TABLE IF NOT EXISTS kyc_challenges (
    id              UUID PRIMARY KEY,
    profile_id      UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    code            TEXT NOT NULL,
    handoff_hash    TEXT UNIQUE NOT NULL,        -- sha256 of the phone link token
    consent_version TEXT NOT NULL,
    selfie_key      TEXT,
    selfie_hash     TEXT,
    expires_at      TIMESTAMPTZ NOT NULL,
    captured_at     TIMESTAMPTZ,
    used_at         TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_kyc_challenges_profile ON kyc_challenges(profile_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_kyc_challenges_expiry ON kyc_challenges(expires_at);
