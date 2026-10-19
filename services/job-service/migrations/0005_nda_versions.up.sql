-- ADR-014: NDA templates with editable articles, a PDF NDA, and NDA versions.
-- jobs.nda_* stay the job's current NDA (the draft before publish); every published
-- NDA is also a frozen, append-only row in nda_versions, and every acceptance points
-- at exactly one of those rows. A job with nda_mode NULL and nda_template 'nda-v1'
-- is the P0 rendering, byte for byte.

ALTER TABLE job.jobs
  ADD COLUMN nda_mode TEXT CHECK (nda_mode IN ('template','file')),
  ADD COLUMN nda_articles JSONB NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(nda_articles) = 'array' AND jsonb_array_length(nda_articles) <= 20),
  ADD COLUMN nda_file_id UUID REFERENCES job.attachments(id);
CREATE INDEX idx_jobs_nda_file ON job.jobs (nda_file_id) WHERE nda_file_id IS NOT NULL;

-- An NDA file is never listed or served as a brief attachment (spec checklist 6).
ALTER TABLE job.attachments
  ADD COLUMN purpose TEXT NOT NULL DEFAULT 'brief' CHECK (purpose IN ('brief','nda'));

CREATE TABLE job.nda_versions (
  job_id UUID NOT NULL REFERENCES job.jobs(id),
  version INT NOT NULL CHECK (version >= 1),
  mode TEXT NOT NULL CHECK (mode IN ('template','file')),
  template TEXT,
  penalty_vnd BIGINT CHECK (penalty_vnd BETWEEN 1 AND 2000000000),
  extra_terms TEXT NOT NULL DEFAULT '',
  articles JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(articles) = 'array'),
  file_id UUID REFERENCES job.attachments(id),
  hash BYTEA NOT NULL CHECK (octet_length(hash) = 32),
  -- the client who confirmed this exact content (C2): who, when, from where
  created_by UUID NOT NULL,
  confirmed_at TIMESTAMPTZ NOT NULL,
  confirmed_ip INET,
  confirmed_user_agent TEXT NOT NULL DEFAULT '' CHECK (char_length(confirmed_user_agent) <= 512),
  -- explicit: confirmed through the hash the client previewed; backfill_p0: a P0 job's
  -- NDA as it was published before versions existed
  confirmation TEXT NOT NULL CHECK (confirmation IN ('explicit','backfill_p0')),
  PRIMARY KEY (job_id, version),
  UNIQUE (job_id, hash),
  CHECK ((mode = 'file') = (file_id IS NOT NULL))
);
CREATE INDEX idx_nda_versions_file ON job.nda_versions (file_id) WHERE file_id IS NOT NULL;
CREATE TRIGGER nda_versions_append_only BEFORE UPDATE OR DELETE ON job.nda_versions
  FOR EACH ROW EXECUTE FUNCTION job.forbid_mutation();
CREATE TRIGGER nda_versions_no_truncate BEFORE TRUNCATE ON job.nda_versions
  FOR EACH STATEMENT EXECUTE FUNCTION job.forbid_mutation();

-- Every NDA published under P0 becomes version 1, with the fields its hash was rendered from.
INSERT INTO job.nda_versions (job_id, version, mode, template, penalty_vnd, extra_terms, hash,
                              created_by, confirmed_at, confirmation)
SELECT id, 1, 'template', nda_template, nda_penalty_vnd, nda_extra_terms, nda_hash,
       client_id, coalesce(published_at, updated_at), 'backfill_p0'
FROM job.jobs WHERE nda_hash IS NOT NULL;

DO $$ BEGIN
  -- C5: the backfill kept every legacy hash
  IF EXISTS (SELECT 1 FROM job.jobs j
             WHERE j.nda_hash IS NOT NULL AND NOT EXISTS (
               SELECT 1 FROM job.nda_versions v WHERE v.job_id = j.id AND v.hash = j.nda_hash)) THEN
    RAISE EXCEPTION '0005_nda_versions: a job NDA hash has no version row';
  END IF;
  -- C1: every existing signature maps to a version (P0 never changed a published hash)
  IF EXISTS (SELECT 1 FROM job.nda_acceptances a
             WHERE NOT EXISTS (
               SELECT 1 FROM job.nda_versions v WHERE v.job_id = a.job_id AND v.hash = a.nda_hash)) THEN
    RAISE EXCEPTION '0005_nda_versions: an NDA acceptance matches no published NDA';
  END IF;
END $$;

-- A signature is always of one exact version (C1). The UNIQUE (job_id, hash) above is its target.
ALTER TABLE job.nda_acceptances
  ADD CONSTRAINT nda_acceptances_version_fk FOREIGN KEY (job_id, nda_hash)
  REFERENCES job.nda_versions (job_id, hash);

-- Downloading an NDA file is audited (C4); reading the NDA text is not.
ALTER TABLE job.access_log
  DROP CONSTRAINT access_log_action_check,
  ADD CONSTRAINT access_log_action_check
    CHECK (action IN ('view_details','download','download_delivery','download_nda'));
