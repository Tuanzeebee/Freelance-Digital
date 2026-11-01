DELETE FROM role_permissions WHERE permission_id IN (SELECT id FROM permissions WHERE code = 'KYC_REVIEW_ALL');
DELETE FROM permissions WHERE code = 'KYC_REVIEW_ALL';
DELETE FROM functions WHERE code = 'KYC_REVIEW';

DROP INDEX IF EXISTS idx_kyc_queue;
DROP INDEX IF EXISTS idx_kyc_one_live;

ALTER TABLE kyc_submissions
    DROP COLUMN IF EXISTS consent_at,
    DROP COLUMN IF EXISTS consent_version,
    DROP COLUMN IF EXISTS doc_expires_on,
    DROP COLUMN IF EXISTS verified_name,
    DROP COLUMN IF EXISTS reject_code;
