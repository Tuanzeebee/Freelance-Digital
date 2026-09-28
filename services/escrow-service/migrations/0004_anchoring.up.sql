-- Module 05 Phase 6 — evidence anchoring (spec §8, ADR-004 phụ lục Phase 6).
--
-- escrow-worker batches order events that are not anchored yet into a Merkle
-- tree; blockchain-service writes the root as the data of a 0-value
-- self-transfer from the anchor key. order_events stays append-only: batch
-- membership lives in anchor_leaves. Only hashes ever leave this database.

CREATE TABLE escrow.anchor_batches (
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
CREATE INDEX idx_anchor_batches_open ON escrow.anchor_batches(requested_at) WHERE status <> 'ANCHORED';

CREATE TABLE escrow.anchor_leaves (
    event_id   UUID PRIMARY KEY REFERENCES escrow.order_events(id),   -- an event is anchored once
    batch_id   UUID NOT NULL REFERENCES escrow.anchor_batches(id),
    leaf_index INTEGER NOT NULL CHECK (leaf_index >= 0),
    UNIQUE (batch_id, leaf_index)
);
CREATE TRIGGER anchor_leaves_append_only BEFORE UPDATE OR DELETE ON escrow.anchor_leaves
    FOR EACH ROW EXECUTE FUNCTION escrow.forbid_mutation();

-- finding unanchored events (anti-join) in creation order
CREATE INDEX idx_order_events_created ON escrow.order_events(created_at, id);
