-- Wave 2 part A (spec 2026-10-21-dot2 D13–D16): a hash chain per job and per contract, built after
-- the fact from the append-only evidence tables (source_key names the source row), and Merkle roots
-- of its events anchored on chain by blockchain-service, like dispute.case_events / anchor_batches.
CREATE TABLE job.chain_events (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_type TEXT NOT NULL CHECK (subject_type IN ('job','contract')),
  subject_id   UUID NOT NULL,
  seq          INT NOT NULL CHECK (seq >= 1),
  kind         TEXT NOT NULL CHECK (kind IN ('nda_version','nda_accepted','access',
                 'contract_version','contract_signature','contract_status')),
  source_key   TEXT NOT NULL UNIQUE,
  payload_hash BYTEA NOT NULL CHECK (octet_length(payload_hash) = 32),
  prev_hash    BYTEA CHECK (prev_hash IS NULL OR octet_length(prev_hash) = 32),
  event_hash   BYTEA NOT NULL CHECK (octet_length(event_hash) = 32),
  created_at   TIMESTAMPTZ NOT NULL,
  UNIQUE (subject_type, subject_id, seq),
  CHECK ((seq = 1) = (prev_hash IS NULL))
);
CREATE TRIGGER chain_events_append_only BEFORE UPDATE OR DELETE ON job.chain_events
  FOR EACH ROW EXECUTE FUNCTION job.forbid_mutation();
CREATE TRIGGER chain_events_no_truncate BEFORE TRUNCATE ON job.chain_events
  FOR EACH STATEMENT EXECUTE FUNCTION job.forbid_mutation();

CREATE TABLE job.anchor_batches (
  id           UUID PRIMARY KEY,
  merkle_root  BYTEA NOT NULL CHECK (octet_length(merkle_root) = 32),
  leaf_count   INTEGER NOT NULL CHECK (leaf_count > 0),
  status       TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','ANCHORED','FAILED')),
  attempts     INTEGER NOT NULL DEFAULT 1,
  requested_at TIMESTAMPTZ NOT NULL,           -- last anchor.requested sent
  last_error   TEXT,
  chain_id     BIGINT,
  tx_hash      TEXT,
  block_number BIGINT,
  anchored_by  TEXT,                           -- the anchor address that sent the tx
  anchored_at  TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK ((status = 'ANCHORED') = (tx_hash IS NOT NULL AND anchored_at IS NOT NULL))
);
CREATE INDEX idx_job_anchor_batches_open ON job.anchor_batches (requested_at) WHERE status <> 'ANCHORED';

CREATE TABLE job.anchor_leaves (
  event_id   UUID PRIMARY KEY REFERENCES job.chain_events(id),   -- an event is anchored once
  batch_id   UUID NOT NULL REFERENCES job.anchor_batches(id),
  leaf_index INTEGER NOT NULL CHECK (leaf_index >= 0),
  UNIQUE (batch_id, leaf_index)
);
CREATE TRIGGER anchor_leaves_append_only BEFORE UPDATE OR DELETE ON job.anchor_leaves
  FOR EACH ROW EXECUTE FUNCTION job.forbid_mutation();
CREATE TRIGGER anchor_leaves_no_truncate BEFORE TRUNCATE ON job.anchor_leaves
  FOR EACH STATEMENT EXECUTE FUNCTION job.forbid_mutation();
-- finding unanchored events (anti-join) in creation order
CREATE INDEX idx_job_chain_events_created ON job.chain_events (created_at, id);
