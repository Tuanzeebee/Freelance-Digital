package usecase

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"testing"
	"time"

	"github.com/google/uuid"
)

func (e *env) anchors(clock func() time.Time) *AnchorUsecase {
	a := NewAnchorUsecase(e.store, 15*time.Minute, "https://testnet.snowtrace.io/")
	if clock != nil {
		a.now = clock
	}
	return a
}

// runAll runs the anchor job until it has nothing left to request.
func (e *env) runAll(a *AnchorUsecase) {
	e.t.Helper()
	for {
		n, err := a.Run(context.Background())
		if err != nil {
			e.t.Fatal(err)
		}
		if n == 0 {
			return
		}
	}
}

func (e *env) proof(a *AnchorUsecase, orderID uuid.UUID) *Proof {
	e.t.Helper()
	p, err := a.Proof(context.Background(), orderID)
	if err != nil {
		e.t.Fatal(err)
	}
	return p
}

// checkProof re-derives everything from the public JSON only: the hash chain
// and each anchored event's Merkle path to its root.
func checkProof(t *testing.T, p *Proof) (chainOK, merkleOK bool) {
	t.Helper()
	chainOK, merkleOK = true, true
	var prev []byte
	for _, ev := range p.Events {
		body, _ := json.Marshal(canonicalEvent{OrderID: p.OrderID, Seq: ev.Seq, FromStatus: ev.FromStatus,
			ToStatus: ev.ToStatus, Actor: ev.Actor, EvidenceHash: ev.EvidenceHash, CreatedAt: ev.CreatedAt})
		h := sha256.Sum256(append(append([]byte{}, prev...), body...))
		stored, _ := hex.DecodeString(ev.EventHash)
		chainOK = chainOK && bytes.Equal(h[:], stored)
		prev = stored
		if ev.Anchor == nil {
			merkleOK = false
			continue
		}
		steps := make([]ProofStep, len(ev.Anchor.Proof))
		for i, s := range ev.Anchor.Proof {
			steps[i].Hash, _ = hex.DecodeString(s.Hash)
			steps[i].Left = s.Side == "left"
		}
		root, _ := hex.DecodeString(ev.Anchor.MerkleRoot)
		merkleOK = merkleOK && VerifyMerkle(stored, steps, root)
	}
	return chainOK, merkleOK
}

func confirmPayload(batchID, root, tx string) []byte {
	b, _ := json.Marshal(map[string]any{"event_id": uuid.NewString(), "schema_version": 1, "batch_id": batchID,
		"merkle_root": root, "chain_id": 43113, "tx_hash": tx, "from": "0x23618E81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f",
		"block_number": 42, "confirmations": 3, "at": time.Now().UTC()})
	return b
}

func TestAnchor_Run_BatchesEventsAndProofVerifies(t *testing.T) {
	e := newEnv(t)
	o, _ := e.funded()
	a := e.anchors(nil)
	e.runAll(a)

	p := e.proof(a, o.ID)
	if len(p.Events) != 2 {
		t.Fatalf("funded order: want 2 events, got %d", len(p.Events))
	}
	if chain, merkle := checkProof(t, p); !chain || !merkle {
		t.Fatalf("fresh proof must verify: chain=%v merkle=%v", chain, merkle)
	}
	an := p.Events[0].Anchor
	if an.Status != "PENDING" || an.TxHash != "" || an.ExplorerURL != "" {
		t.Fatalf("not yet on chain: %+v", an)
	}
	req := e.outboxBy(TopicAnchorRequested, "batch_id", uuid.MustParse(an.BatchID))
	if len(req) != 1 || req[0]["merkle_root"] != "0x"+an.MerkleRoot {
		t.Fatalf("one anchor.requested with the root: %v", req)
	}
	// every event lands in exactly one batch
	if e.count(`SELECT count(*) FROM escrow.anchor_leaves l JOIN escrow.order_events e ON e.id = l.event_id
		WHERE e.order_id = $1`, o.ID) != 2 {
		t.Fatal("each event must be one leaf")
	}
	if _, err := a.Proof(context.Background(), uuid.New()); err != ErrNotFound {
		t.Fatalf("unknown order: %v", err)
	}
}

func TestAnchor_UnbatchedEvent_ProofHasNoAnchorYet(t *testing.T) {
	e := newEnv(t)
	a := e.anchors(nil)
	e.runAll(a)
	o := e.create(e.buyer(), e.listed().AssetID, MethodVietQR)
	p := e.proof(a, o.ID)
	if chain, merkle := checkProof(t, p); !chain || merkle || p.Events[0].Anchor != nil {
		t.Fatalf("new event: chain ok, not anchored yet: chain=%v merkle=%v", chain, merkle)
	}
}

func TestAnchor_Confirmed_RecordedOnce(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	o, _ := e.funded()
	a := e.anchors(nil)
	e.runAll(a)
	an := e.proof(a, o.ID).Events[0].Anchor

	if err := a.ApplyConfirmed(ctx, confirmPayload(an.BatchID, "0x"+an.MerkleRoot, tx64("a"))); err != nil {
		t.Fatal(err)
	}
	// a redelivered request anchored twice; the second confirmation changes nothing
	if err := a.ApplyConfirmed(ctx, confirmPayload(an.BatchID, "0x"+an.MerkleRoot, tx64("b"))); err != nil {
		t.Fatal(err)
	}
	got := e.proof(a, o.ID).Events[1].Anchor
	if got.Status != "ANCHORED" || got.TxHash != tx64("a") || got.BlockNumber != 42 || got.ChainID != 43113 ||
		got.ExplorerURL != "https://testnet.snowtrace.io/tx/"+tx64("a") ||
		got.AnchoredBy != "0x23618e81e3f5cdf7f54c3d65f7fbc0abf5b21e8f" {
		t.Fatalf("anchored once with the first tx: %+v", got)
	}
	// a failure arriving late cannot undo it
	fail, _ := json.Marshal(map[string]any{"batch_id": an.BatchID, "merkle_root": "0x" + an.MerkleRoot, "reason": "TX_TIMEOUT"})
	if err := a.ApplyFailed(ctx, fail); err != nil {
		t.Fatal(err)
	}
	if e.proof(a, o.ID).Events[0].Anchor.Status != "ANCHORED" {
		t.Fatal("late failure must not un-anchor")
	}
}

func TestAnchor_ConfirmedWithOtherRoot_Ignored(t *testing.T) {
	e := newEnv(t)
	o, _ := e.funded()
	a := e.anchors(nil)
	e.runAll(a)
	an := e.proof(a, o.ID).Events[0].Anchor
	if err := a.ApplyConfirmed(context.Background(), confirmPayload(an.BatchID, tx64("c"), tx64("d"))); err != nil {
		t.Fatal(err)
	}
	if e.proof(a, o.ID).Events[0].Anchor.Status != "PENDING" {
		t.Fatal("a tx carrying another root must not anchor the batch")
	}
	for _, bad := range []string{`{`, `{"batch_id":"x","merkle_root":"0x00"}`} {
		if err := a.ApplyConfirmed(context.Background(), []byte(bad)); err == nil {
			t.Fatalf("bad payload accepted: %s", bad)
		}
	}
}

// spec test 24 (second half): the RPC is down → the batch fails, the order
// flow is untouched, and the worker requests the batch again later.
func TestAnchor_Failed_RetriedLater(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	o, s := e.funded()
	a := e.anchors(nil)
	e.runAll(a)
	an := e.proof(a, o.ID).Events[0].Anchor
	fail, _ := json.Marshal(map[string]any{"batch_id": an.BatchID, "merkle_root": "0x" + an.MerkleRoot,
		"reason": "SEND_FAILED: connection refused"})
	if err := a.ApplyFailed(ctx, fail); err != nil {
		t.Fatal(err)
	}
	if got := e.proof(a, o.ID).Events[0].Anchor.Status; got != "FAILED" {
		t.Fatalf("status %s, want FAILED", got)
	}
	if _, err := s.Confirm(ctx, Viewer{AccountID: o.BuyerID}, o.ID); err != nil {
		t.Fatalf("anchoring must not block the money flow: %v", err)
	}

	e.runAll(a) // not stale yet
	bid := uuid.MustParse(an.BatchID)
	if len(e.outboxBy(TopicAnchorRequested, "batch_id", bid)) != 1 {
		t.Fatal("retried before ANCHOR_RETRY_AFTER")
	}
	e.runAll(e.anchors(later(16 * time.Minute)))
	if len(e.outboxBy(TopicAnchorRequested, "batch_id", bid)) != 2 ||
		e.count(`SELECT count(*) FROM escrow.anchor_batches WHERE id = $1 AND status = 'PENDING' AND attempts = 2`, bid) != 1 {
		t.Fatal("stale failed batch must be requested again")
	}
	// the completion event went into a new batch; the whole history still verifies
	if chain, merkle := checkProof(t, e.proof(a, o.ID)); !chain || !merkle {
		t.Fatalf("chain=%v merkle=%v", chain, merkle)
	}
}

// spec test 24 (first half): editing an event in the DB breaks the proof.
func TestAnchor_EventEditedInDB_ProofFails(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	o, _ := e.funded()
	a := e.anchors(nil)
	e.runAll(a)
	edit := func(sql string) {
		t.Helper()
		if _, err := e.pool.Exec(ctx, `ALTER TABLE escrow.order_events DISABLE TRIGGER order_events_append_only`); err != nil {
			t.Fatal(err)
		}
		defer e.pool.Exec(ctx, `ALTER TABLE escrow.order_events ENABLE TRIGGER order_events_append_only`) //nolint:errcheck
		if _, err := e.pool.Exec(ctx, sql, o.ID); err != nil {
			t.Fatal(err)
		}
	}

	edit(`UPDATE escrow.order_events SET actor = 'admin' WHERE order_id = $1 AND seq = 2`)
	if chain, _ := checkProof(t, e.proof(a, o.ID)); chain {
		t.Fatal("edited field must break the hash chain")
	}
	// a careful forger also rewrites the hash: the chain holds, the Merkle root does not
	evs, _ := e.store.Events(ctx, o.ID)
	forged := hex.EncodeToString(EventHash(evs[0].EventHash, evs[1]))
	edit(`UPDATE escrow.order_events SET event_hash = decode('` + forged + `', 'hex') WHERE order_id = $1 AND seq = 2`)
	if chain, merkle := checkProof(t, e.proof(a, o.ID)); !chain || merkle {
		t.Fatalf("rewritten hash: chain=%v (want true) merkle=%v (want false)", chain, merkle)
	}
}
