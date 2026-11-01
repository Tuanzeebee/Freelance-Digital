-- ADR-033: manual KYC review. What outlives the deleted images, the consent the
-- user gave, and the permission reviewers need.

ALTER TABLE kyc_submissions
    ADD COLUMN IF NOT EXISTS reject_code     TEXT
        CHECK (reject_code IN ('blurry','doc_expired','doc_invalid','selfie_mismatch','suspected_fake','other')),
    ADD COLUMN IF NOT EXISTS verified_name   TEXT,
    ADD COLUMN IF NOT EXISTS doc_expires_on  DATE,
    ADD COLUMN IF NOT EXISTS consent_version TEXT,
    ADD COLUMN IF NOT EXISTS consent_at      TIMESTAMPTZ;

-- Older rows could stack up while one was live: keep the newest under review.
UPDATE kyc_submissions s SET status = 'rejected', reject_code = 'other', reject_reason = 'superseded by a newer submission'
 WHERE s.status IN ('pending','ai_passed','ai_flagged')
   AND EXISTS (SELECT 1 FROM kyc_submissions n
                WHERE n.profile_id = s.profile_id AND n.submitted_at > s.submitted_at
                  AND n.status IN ('pending','ai_passed','ai_flagged'));

-- One submission under review per account, also against concurrent submits.
CREATE UNIQUE INDEX IF NOT EXISTS idx_kyc_one_live ON kyc_submissions(profile_id)
    WHERE status IN ('pending','ai_passed','ai_flagged');
CREATE INDEX IF NOT EXISTS idx_kyc_queue ON kyc_submissions(submitted_at)
    WHERE status IN ('pending','ai_passed','ai_flagged');

INSERT INTO functions (module_id, code, name, http_method, api_path)
SELECT id, 'KYC_REVIEW', 'Duyệt hồ sơ KYC', 'POST', '/api/v1/admin/kyc/:id/review'
  FROM modules WHERE code = 'ADMIN'
ON CONFLICT (code) DO NOTHING;

INSERT INTO permissions (function_id, code, name, scope)
SELECT id, 'KYC_REVIEW_ALL', 'Duyệt hồ sơ KYC', 'ALL'
  FROM functions WHERE code = 'KYC_REVIEW'
ON CONFLICT (code) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
  FROM roles r JOIN permissions p ON p.code = 'KYC_REVIEW_ALL'
 WHERE r.code IN ('MODERATOR', 'ADMIN', 'SUPER_ADMIN')
ON CONFLICT DO NOTHING;
