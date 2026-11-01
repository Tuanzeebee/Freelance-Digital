UPDATE kyc_submissions SET reject_code = 'other' WHERE reject_code = 'doc_in_use';
ALTER TABLE kyc_submissions DROP CONSTRAINT IF EXISTS kyc_submissions_reject_code_check;
ALTER TABLE kyc_submissions ADD CONSTRAINT kyc_submissions_reject_code_check
    CHECK (reject_code IN ('blurry','doc_expired','doc_invalid','selfie_mismatch','suspected_fake','other','expired'));

DROP TABLE IF EXISTS kyc_identities;
