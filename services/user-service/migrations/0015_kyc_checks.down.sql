DROP TABLE IF EXISTS kyc_challenges;
DROP TABLE IF EXISTS kyc_doc_numbers;

DROP INDEX IF EXISTS idx_kyc_back_hash;
DROP INDEX IF EXISTS idx_kyc_front_hash;
DROP INDEX IF EXISTS idx_kyc_doc_number;
DROP INDEX IF EXISTS idx_kyc_undeleted;

UPDATE kyc_submissions SET reject_code = 'other' WHERE reject_code = 'expired';
ALTER TABLE kyc_submissions DROP CONSTRAINT IF EXISTS kyc_submissions_reject_code_check;
ALTER TABLE kyc_submissions ADD CONSTRAINT kyc_submissions_reject_code_check
    CHECK (reject_code IN ('blurry','doc_expired','doc_invalid','selfie_mismatch','suspected_fake','other'));

ALTER TABLE kyc_submissions
    DROP COLUMN IF EXISTS images_deleted_at,
    DROP COLUMN IF EXISTS flags,
    DROP COLUMN IF EXISTS doc_number_hmac,
    DROP COLUMN IF EXISTS review_data,
    DROP COLUMN IF EXISTS challenge_code;
