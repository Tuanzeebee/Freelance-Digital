-- Module 02 Phase 6 (KYC): after review the original images are DELETED from
-- the private bucket (§6.4 retention 0); their sha256 digests survive here so
-- a submission can still be proven against a re-presented document.
ALTER TABLE kyc_submissions
    ADD COLUMN IF NOT EXISTS doc_hashes JSONB NOT NULL DEFAULT '{}';
