-- ADR-035: an optional logo for public jobs and AI moderation of image files (brief images and logos).
-- moderation is NULL for files that are not images; only 'approved' images are shown to anyone but the owner.
ALTER TABLE job.attachments DROP CONSTRAINT attachments_purpose_check,
  ADD CONSTRAINT attachments_purpose_check CHECK (purpose IN ('brief','nda','logo'));
ALTER TABLE job.attachments DROP CONSTRAINT attachments_reject_reason_check,
  ADD CONSTRAINT attachments_reject_reason_check CHECK (reject_reason IN
    ('type_mismatch','archive','macro','active_content','infected','heuristic','size','inappropriate'));
ALTER TABLE job.attachments
  ADD COLUMN moderation TEXT NULL CHECK (moderation IN ('pending','approved','rejected')),
  ADD COLUMN moderation_requested_at TIMESTAMPTZ NULL;
CREATE INDEX idx_attachments_moderation_pending ON job.attachments(moderation_requested_at) WHERE moderation = 'pending';

ALTER TABLE job.jobs ADD COLUMN logo_id UUID NULL REFERENCES job.attachments(id);
CREATE INDEX idx_jobs_logo_id ON job.jobs(logo_id);
