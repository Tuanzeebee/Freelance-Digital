-- Two real people can share a name and a birth date, so unlike kyc_doc_numbers
-- this only warns a reviewer and one key may belong to several accounts.
CREATE TABLE IF NOT EXISTS kyc_identities (
    identity_hmac TEXT NOT NULL,                 -- never the name or the date
    profile_id    UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    recorded_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (identity_hmac, profile_id)
);
CREATE INDEX IF NOT EXISTS idx_kyc_identities_profile ON kyc_identities(profile_id);

ALTER TABLE kyc_submissions DROP CONSTRAINT IF EXISTS kyc_submissions_reject_code_check;
ALTER TABLE kyc_submissions ADD CONSTRAINT kyc_submissions_reject_code_check
    CHECK (reject_code IN ('blurry','doc_expired','doc_invalid','selfie_mismatch','suspected_fake','other','expired','doc_in_use'));
