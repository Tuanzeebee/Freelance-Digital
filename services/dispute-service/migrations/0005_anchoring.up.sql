-- Module 06 Phase 7 (spec §8, ADR-006 Q10): case timeline anchoring.
--
-- dispute-worker batches case events not anchored yet into a Merkle tree and
-- publishes anchor.requested; blockchain-service (the one anchor key, so no
-- nonce race with escrow — D7) writes the root on chain. case_events stays
-- append-only: batch membership lives in anchor_leaves. Only hashes leave.

CREATE TABLE dispute.anchor_batches (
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
CREATE INDEX idx_anchor_batches_open ON dispute.anchor_batches(requested_at) WHERE status <> 'ANCHORED';

CREATE TABLE dispute.anchor_leaves (
    event_id   UUID PRIMARY KEY REFERENCES dispute.case_events(id),   -- an event is anchored once
    batch_id   UUID NOT NULL REFERENCES dispute.anchor_batches(id),
    leaf_index INTEGER NOT NULL CHECK (leaf_index >= 0),
    UNIQUE (batch_id, leaf_index)
);
CREATE TRIGGER anchor_leaves_append_only BEFORE UPDATE OR DELETE ON dispute.anchor_leaves
    FOR EACH ROW EXECUTE FUNCTION dispute.forbid_mutation();

-- finding unanchored events (anti-join) in creation order
CREATE INDEX idx_case_events_created ON dispute.case_events(created_at, id);
