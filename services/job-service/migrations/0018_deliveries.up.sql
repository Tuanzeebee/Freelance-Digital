-- Delivery & milestone acceptance, Phase 1 (docs/planning/delivery-milestone, 04 §2–§3, decisions in 08).
-- The freelancer of a signed contract submits a milestone (note, https links, scanned files); the client
-- accepts it or asks for a revision. Submissions and decisions are append-only evidence in the hash
-- chain; a milestone's state is derived from them, never stored. No money moves here (ADR-017 D1).

-- One row per submission. version counts the submissions of one milestone from 1.
CREATE TABLE job.deliveries (
  id            UUID PRIMARY KEY,
  contract_id   UUID NOT NULL,
  milestone_seq INT NOT NULL CHECK (milestone_seq BETWEEN 1 AND 5),
  version       INT NOT NULL CHECK (version >= 1),
  note          TEXT NOT NULL CHECK (char_length(note) BETWEEN 1 AND 2000),
  links         JSONB NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(links) = 'array' AND jsonb_array_length(links) <= 5),
  manifest_hash BYTEA NOT NULL CHECK (octet_length(manifest_hash) = 32),
  account_id    UUID NOT NULL,
  at            TIMESTAMPTZ NOT NULL,
  UNIQUE (contract_id, milestone_seq, version),
  FOREIGN KEY (contract_id, milestone_seq) REFERENCES job.contract_milestones (contract_id, seq)
);
CREATE INDEX idx_deliveries_contract_at ON job.deliveries (contract_id, at);

-- At most one decision per submission (the UNIQUE is what stops a client and the auto-accept round
-- from both deciding). auto_accepted has no account; a revision request has a reason.
CREATE TABLE job.delivery_reviews (
  id          UUID PRIMARY KEY,
  delivery_id UUID NOT NULL UNIQUE REFERENCES job.deliveries(id),
  contract_id UUID NOT NULL REFERENCES job.contracts(id),
  decision    TEXT NOT NULL CHECK (decision IN ('accepted','revision_requested','auto_accepted')),
  reason      TEXT NOT NULL DEFAULT '',
  account_id  UUID,
  at          TIMESTAMPTZ NOT NULL,
  CHECK ((decision = 'revision_requested') = (char_length(reason) BETWEEN 1 AND 1000)),
  CHECK ((decision = 'auto_accepted') = (account_id IS NULL))
);
CREATE INDEX idx_delivery_reviews_contract_at ON job.delivery_reviews (contract_id, at);

CREATE TRIGGER deliveries_append_only BEFORE UPDATE OR DELETE ON job.deliveries
  FOR EACH ROW EXECUTE FUNCTION job.forbid_mutation();
CREATE TRIGGER deliveries_no_truncate BEFORE TRUNCATE ON job.deliveries
  FOR EACH STATEMENT EXECUTE FUNCTION job.forbid_mutation();
CREATE TRIGGER delivery_reviews_append_only BEFORE UPDATE OR DELETE ON job.delivery_reviews
  FOR EACH ROW EXECUTE FUNCTION job.forbid_mutation();
CREATE TRIGGER delivery_reviews_no_truncate BEFORE TRUNCATE ON job.delivery_reviews
  FOR EACH STATEMENT EXECUTE FUNCTION job.forbid_mutation();

-- D12: a milestone takes at most max_revisions + 1 submissions (second line behind the usecase).
CREATE FUNCTION job.deliveries_version_cap() RETURNS trigger AS $$
DECLARE cap INT;
BEGIN
  SELECT max_revisions + 1 INTO cap FROM job.contract_milestones
    WHERE contract_id = NEW.contract_id AND seq = NEW.milestone_seq;
  IF NEW.version > cap THEN
    RAISE EXCEPTION 'delivery version % exceeds % for milestone %', NEW.version, cap, NEW.milestone_seq
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER deliveries_version_cap BEFORE INSERT ON job.deliveries
  FOR EACH ROW EXECUTE FUNCTION job.deliveries_version_cap();

-- D10: once a contract left draft/sent, its milestone structure (rows, seq) and the review rules the
-- deliveries depend on (review_days, max_revisions) are frozen. Dates, titles and amounts are not
-- checked here: the application never edits them after signing.
CREATE FUNCTION job.contract_milestones_frozen() RETURNS trigger AS $$
DECLARE s TEXT;
BEGIN
  SELECT status INTO s FROM job.contracts WHERE id = coalesce(NEW.contract_id, OLD.contract_id);
  IF s IS NULL OR s IN ('draft','sent') THEN
    RETURN coalesce(NEW, OLD);
  END IF;
  IF TG_OP <> 'UPDATE' OR NEW.contract_id <> OLD.contract_id OR NEW.seq <> OLD.seq
     OR NEW.review_days <> OLD.review_days OR NEW.max_revisions <> OLD.max_revisions THEN
    RAISE EXCEPTION 'milestones of a % contract are frozen', s USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER contract_milestones_frozen BEFORE INSERT OR UPDATE OR DELETE ON job.contract_milestones
  FOR EACH ROW EXECUTE FUNCTION job.contract_milestones_frozen();

-- Delivery files reuse job.attachments (scan, sealing, moderation). job_id stays the contract's job.
ALTER TABLE job.attachments
  ADD COLUMN contract_id UUID REFERENCES job.contracts(id),
  ADD COLUMN milestone_seq INT,
  ADD COLUMN delivery_id UUID REFERENCES job.deliveries(id);
ALTER TABLE job.attachments DROP CONSTRAINT attachments_purpose_check,
  ADD CONSTRAINT attachments_purpose_check CHECK (purpose IN ('brief','nda','logo','delivery')),
  ADD CONSTRAINT attachments_delivery_target CHECK ((purpose = 'delivery') = (contract_id IS NOT NULL AND milestone_seq IS NOT NULL)),
  ADD CONSTRAINT attachments_delivery_link CHECK (delivery_id IS NULL OR purpose = 'delivery');
CREATE INDEX idx_attachments_delivery_pending ON job.attachments (contract_id, milestone_seq)
  WHERE purpose = 'delivery' AND deleted_at IS NULL;
CREATE INDEX idx_attachments_delivery ON job.attachments (delivery_id) WHERE delivery_id IS NOT NULL;
CREATE INDEX idx_attachments_contract ON job.attachments (contract_id) WHERE contract_id IS NOT NULL;

-- D27: a file attached to a submission keeps that link and its identity for good, so the access log
-- (attachment_id) always leads back to the right submission. Scan and moderation results may change.
CREATE FUNCTION job.attachments_delivery_frozen() RETURNS trigger AS $$
BEGIN
  IF OLD.delivery_id IS NOT NULL AND (NEW.delivery_id IS DISTINCT FROM OLD.delivery_id
     OR NEW.contract_id IS DISTINCT FROM OLD.contract_id OR NEW.milestone_seq IS DISTINCT FROM OLD.milestone_seq
     OR NEW.content_hash <> OLD.content_hash OR NEW.storage_key <> OLD.storage_key OR NEW.filename <> OLD.filename
     OR NEW.deleted_at IS NOT NULL) THEN
    RAISE EXCEPTION 'attachment % belongs to a delivery', OLD.id USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER attachments_delivery_frozen BEFORE UPDATE ON job.attachments
  FOR EACH ROW EXECUTE FUNCTION job.attachments_delivery_frozen();
CREATE TRIGGER attachments_delivery_no_delete BEFORE DELETE ON job.attachments
  FOR EACH ROW WHEN (OLD.delivery_id IS NOT NULL) EXECUTE FUNCTION job.forbid_mutation();

ALTER TABLE job.contracts DROP CONSTRAINT contracts_status_check;
ALTER TABLE job.contracts ADD CONSTRAINT contracts_status_check
  CHECK (status IN ('draft','sent','signed','declined','cancelled','terminated','completed'));

-- review_due_soon: the client, 24h before the review deadline (D3); review_overdue: both parties, for a
-- contract without an auto-accept clause (X1-A). Both are sent by Phase 2; the kinds exist from here.
ALTER TABLE job.contract_reminders DROP CONSTRAINT contract_reminders_kind_check;
ALTER TABLE job.contract_reminders ADD CONSTRAINT contract_reminders_kind_check CHECK (kind IN ('plan_missing',
  'start_due','start_overdue','start_final','milestone_due_soon','milestone_overdue','review_due_soon','review_overdue'));

-- D6b: a moderator downloading a delivery file gives a reason; the usecase requires it, this checks the shape.
ALTER TABLE job.access_log
  ADD COLUMN reason_code TEXT CHECK (reason_code IN ('dispute_review','abuse_report','legal_request','other')),
  ADD COLUMN reason_text TEXT NOT NULL DEFAULT '',
  ADD CONSTRAINT access_log_reason_shape CHECK ((reason_code IS NOT NULL OR reason_text = '')
    AND (reason_code IS DISTINCT FROM 'other' OR char_length(reason_text) BETWEEN 1 AND 200));

ALTER TABLE job.chain_events DROP CONSTRAINT chain_events_kind_check;
ALTER TABLE job.chain_events ADD CONSTRAINT chain_events_kind_check CHECK (kind IN ('nda_version','nda_accepted',
  'access','contract_version','contract_signature','contract_status','board_event','termination_note',
  'start_plan','progress_update','contract_reminder','delivery','delivery_review'));
