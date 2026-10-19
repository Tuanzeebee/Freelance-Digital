ALTER TABLE job.jobs
  ADD COLUMN visibility TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public','anonymous','nda')),
  ADD COLUMN summary TEXT NOT NULL DEFAULT '' CHECK (char_length(summary) <= 300),
  -- cận dưới 100.000 chỉ kiểm lúc publish (validate); nháp được lưu số nhỏ hơn, nên CHECK chỉ chặn ≤ 0, giống budget_min_vnd
  ADD COLUMN nda_penalty_vnd BIGINT CHECK (nda_penalty_vnd BETWEEN 1 AND 2000000000),
  ADD COLUMN nda_extra_terms TEXT NOT NULL DEFAULT '' CHECK (char_length(nda_extra_terms) <= 2000),
  ADD COLUMN nda_template TEXT,
  ADD COLUMN nda_hash BYTEA CHECK (nda_hash IS NULL OR octet_length(nda_hash) = 32);

CREATE FUNCTION job.forbid_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME USING ERRCODE = '55000';
END $$ LANGUAGE plpgsql;

CREATE TABLE job.nda_acceptances (
  job_id UUID NOT NULL REFERENCES job.jobs(id),
  account_id UUID NOT NULL,
  nda_hash BYTEA NOT NULL,
  accepted_at TIMESTAMPTZ NOT NULL,
  ip INET,
  user_agent TEXT NOT NULL DEFAULT '' CHECK (char_length(user_agent) <= 512),
  PRIMARY KEY (job_id, account_id, nda_hash)
);
CREATE TRIGGER nda_acceptances_append_only BEFORE UPDATE OR DELETE ON job.nda_acceptances
  FOR EACH ROW EXECUTE FUNCTION job.forbid_mutation();

CREATE TABLE job.access_log (
  id UUID PRIMARY KEY,
  job_id UUID NOT NULL REFERENCES job.jobs(id),
  account_id UUID NOT NULL,
  attachment_id UUID REFERENCES job.attachments(id),
  action TEXT NOT NULL CHECK (action IN ('view_details','download','download_delivery')),
  content_hash BYTEA,
  at TIMESTAMPTZ NOT NULL,
  ip INET
);
CREATE INDEX idx_access_log_job ON job.access_log (job_id, at DESC, id DESC);
CREATE INDEX idx_access_log_viewer ON job.access_log (job_id, account_id, action, at DESC);
CREATE INDEX idx_access_log_attachment ON job.access_log (attachment_id) WHERE attachment_id IS NOT NULL;
CREATE TRIGGER access_log_append_only BEFORE UPDATE OR DELETE ON job.access_log
  FOR EACH ROW EXECUTE FUNCTION job.forbid_mutation();
