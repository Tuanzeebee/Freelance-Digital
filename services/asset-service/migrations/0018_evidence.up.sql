-- PE-1 Part B (spec 2026-12-01 §5): file manifest, signed evidence receipts in one hash chain per
-- asset, and their anchoring batches (same shape as escrow, dispute and job-service).

-- Per-file hashes stay private: only their root and counts are published (a small file with a
-- guessable secret could be brute-forced from its hash).
CREATE TABLE asset_files (
  asset_id   UUID NOT NULL REFERENCES assets(id),
  path       TEXT NOT NULL CHECK (octet_length(path) BETWEEN 1 AND 1024),
  size_bytes BIGINT NOT NULL CHECK (size_bytes >= 0),
  sha256     BYTEA NOT NULL CHECK (octet_length(sha256) = 32),
  PRIMARY KEY (asset_id, path)
);
CREATE INDEX idx_asset_files_sha256 ON asset_files (sha256);

CREATE FUNCTION evidence_forbid_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME USING ERRCODE = '55000';
END $$ LANGUAGE plpgsql;

CREATE TABLE evidence_receipts (
  id           UUID PRIMARY KEY,
  asset_id     UUID NOT NULL REFERENCES assets(id),
  seq          INT NOT NULL CHECK (seq >= 1),
  level        TEXT NOT NULL CHECK (level IN ('L1_INTEGRITY','L2_CHECKS','P1_RENDER')),
  content_hash CHAR(64) NOT NULL,
  file_root    BYTEA CHECK (file_root IS NULL OR octet_length(file_root) = 32),
  dedupe       TEXT NOT NULL DEFAULT '',         -- on-chain id for L1, empty for L2, preview id for P1
  kid          TEXT NOT NULL,
  jws          TEXT NOT NULL,                    -- the signed bytes are the only truth
  prev_hash    BYTEA CHECK (prev_hash IS NULL OR octet_length(prev_hash) = 32),
  event_hash   BYTEA NOT NULL CHECK (octet_length(event_hash) = 32),
  created_at   TIMESTAMPTZ NOT NULL,
  UNIQUE (asset_id, seq),
  UNIQUE (asset_id, level, content_hash, dedupe),
  CHECK ((seq = 1) = (prev_hash IS NULL))
);
CREATE INDEX idx_evidence_receipts_created ON evidence_receipts (created_at, id);
-- Row changes are refused; TRUNCATE stays possible for test stacks (e2e reset), and the anchored
-- roots on chain show any rewrite anyway.
CREATE TRIGGER evidence_receipts_append_only BEFORE UPDATE OR DELETE ON evidence_receipts
  FOR EACH ROW EXECUTE FUNCTION evidence_forbid_mutation();

CREATE TABLE evidence_anchor_batches (
  id           UUID PRIMARY KEY,
  merkle_root  BYTEA NOT NULL CHECK (octet_length(merkle_root) = 32),
  leaf_count   INTEGER NOT NULL CHECK (leaf_count > 0),
  status       TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','ANCHORED','FAILED')),
  attempts     INTEGER NOT NULL DEFAULT 1,
  requested_at TIMESTAMPTZ NOT NULL,             -- last anchor.requested sent
  last_error   TEXT,
  chain_id     BIGINT,
  tx_hash      TEXT,
  block_number BIGINT,
  anchored_by  TEXT,                             -- the anchor address that sent the tx
  anchored_at  TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK ((status = 'ANCHORED') = (tx_hash IS NOT NULL AND anchored_at IS NOT NULL))
);
CREATE INDEX idx_evidence_anchor_batches_open ON evidence_anchor_batches (requested_at) WHERE status <> 'ANCHORED';

CREATE TABLE evidence_anchor_leaves (
  receipt_id UUID PRIMARY KEY REFERENCES evidence_receipts(id),  -- a receipt is anchored once
  batch_id   UUID NOT NULL REFERENCES evidence_anchor_batches(id),
  leaf_index INTEGER NOT NULL CHECK (leaf_index >= 0),
  UNIQUE (batch_id, leaf_index)
);
CREATE TRIGGER evidence_anchor_leaves_append_only BEFORE UPDATE OR DELETE ON evidence_anchor_leaves
  FOR EACH ROW EXECUTE FUNCTION evidence_forbid_mutation();
