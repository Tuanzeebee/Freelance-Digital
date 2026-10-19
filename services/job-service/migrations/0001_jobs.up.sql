CREATE SCHEMA IF NOT EXISTS job;

CREATE TABLE job.jobs (
  id UUID PRIMARY KEY,
  client_id UUID NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('draft','open','closed')),
  title TEXT NOT NULL DEFAULT '',
  category TEXT CHECK (category IN ('design','programming','blockchain','writing','marketing','music')),
  project_type TEXT CHECK (project_type IN ('one_time','long_term')),
  level TEXT CHECK (level IN ('beginner','intermediate','expert')),
  skills TEXT[] NOT NULL DEFAULT '{}',
  description TEXT NOT NULL DEFAULT '',
  deliverables TEXT[] NOT NULL DEFAULT '{}',
  target_audience TEXT NOT NULL DEFAULT '',
  figma_url TEXT,
  budget_type TEXT CHECK (budget_type IN ('range','fixed')),
  budget_min_vnd BIGINT CHECK (budget_min_vnd > 0),
  budget_max_vnd BIGINT CHECK (budget_max_vnd >= budget_min_vnd),
  duration_days INT CHECK (duration_days BETWEEN 1 AND 365),
  deadline DATE,
  flags TEXT[] NOT NULL DEFAULT '{}',
  flagged_at TIMESTAMPTZ,
  close_reason TEXT,
  published_at TIMESTAMPTZ,
  closed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  deleted_at TIMESTAMPTZ
);
CREATE INDEX idx_jobs_client ON job.jobs (client_id, created_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX idx_jobs_open ON job.jobs (published_at DESC, id DESC) WHERE status = 'open' AND deleted_at IS NULL;
CREATE INDEX idx_jobs_category ON job.jobs (category, published_at DESC) WHERE status = 'open' AND deleted_at IS NULL;
CREATE INDEX idx_jobs_skills ON job.jobs USING GIN (skills);
CREATE INDEX idx_jobs_flagged ON job.jobs (flagged_at) WHERE flagged_at IS NOT NULL AND deleted_at IS NULL;

CREATE TABLE job.attachments (
  id UUID PRIMARY KEY,
  job_id UUID NOT NULL REFERENCES job.jobs(id),
  uploaded_by UUID NOT NULL,
  filename TEXT NOT NULL,
  size_bytes BIGINT NOT NULL,
  content_hash BYTEA NOT NULL,
  mime_type TEXT,
  scan_status TEXT NOT NULL CHECK (scan_status IN ('pending','clean','rejected')),
  reject_reason TEXT CHECK (reject_reason IN ('type_mismatch','archive','macro','active_content','infected','heuristic','size')),
  storage_key TEXT NOT NULL,
  scanned_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL,
  deleted_at TIMESTAMPTZ
);
CREATE INDEX idx_attachments_job ON job.attachments (job_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_attachments_strikes ON job.attachments (uploaded_by, created_at) WHERE reject_reason IN ('infected','heuristic');
