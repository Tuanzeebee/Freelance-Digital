package usecase

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"strings"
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

func (e *env) proof(a *AnchorUsecase, caseNo string) *Proof {
	e.t.Helper()
	p, err := a.Proof(context.Background(), caseNo)
	if err != nil {
		e.t.Fatal(err)
	}
	return p
}

// batchRequests counts anchor.requested messages for a batch.
func (e *env) batchRequests(batchID string) int {
	return e.count(`SELECT count(*) FROM dispute.outbox WHERE routing_key = $1 AND payload->>'batch_id' = $2`,
		TopicAnchorRequested, batchID)
}

func hash64(seed string) string { return "0x" + strings.Repeat(seed, 64)[:64] }

// checkProof re-derives everything from the public JSON only: the hash chain
// and each anchored event's Merkle path to its root.
func checkProof(t *testing.T, p *Proof) (chainOK, merkleOK bool) {
	t.Helper()
	chainOK, merkleOK = true, true
	var prev []byte
	for _, ev := range p.Events {
		body, _ := json.Marshal(canonicalEvent{CaseID: p.CaseID, Seq: ev.Seq, FromStatus: ev.FromStatus,
			ToStatus: ev.ToStatus, Action: ev.Action, ActorRole: ev.ActorRole, PayloadHash: ev.PayloadHash,
			PublicSummary: ev.PublicSummary, CreatedAt: ev.CreatedAt})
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

// spec §8: every case event lands in one Merkle batch; the public proof and
// the parties' timeline verify from their JSON alone, with no actor ids.
func TestAnchor_Run_BatchesEventsProofAndTimeline(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	d := e.open()
	a := e.anchors(nil)
	e.runAll(a)

	p := e.proof(a, d.caseNo)
	if len(p.Events) == 0 || p.CaseNo != d.caseNo {
		t.Fatalf("proof: %+v", p)
	}
	if chain, merkle := checkProof(t, p); !chain || !merkle {
		t.Fatalf("fresh proof must verify: chain=%v merkle=%v", chain, merkle)
	}
	an := p.Events[0].Anchor
	if an.Status != "PENDING" || an.TxHash != "" || an.ExplorerURL != "" {
		t.Fatalf("not yet on chain: %+v", an)
	}
	if e.batchRequests(an.BatchID) != 1 {
		t.Fatal("one anchor.requested per batch")
	}
	if e.count(`SELECT count(*) FROM dispute.anchor_leaves l JOIN dispute.case_events ev ON ev.id = l.event_id
		WHERE ev.case_id = $1`, e.get(d.caseNo).ID) != len(p.Events) {
		t.Fatal("each event must be one leaf")
	}
	raw, _ := json.Marshal(p)
	for _, id := range []uuid.UUID{d.buyer.AccountID, d.seller.AccountID} {
		if bytes.Contains(raw, []byte(id.String())) {
			t.Fatal("the public proof must not carry account ids")
		}
	}

	tl, err := a.Timeline(ctx, d.seller, d.caseNo)
	if err != nil || len(tl.Events) != len(p.Events) {
		t.Fatalf("party timeline: %v", err)
	}
	if _, err := a.Timeline(ctx, Viewer{AccountID: uuid.New()}, d.caseNo); !errors.Is(err, ErrNotFound) {
		t.Fatalf("stranger timeline: %v", err)
	}
	if _, err := a.Proof(ctx, "DSP-2026-999999999"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("unknown case: %v", err)
	}
	if _, err := a.Timeline(ctx, d.buyer, "DSP-2026-999999999"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("unknown case timeline: %v", err)
	}
}

func TestAnchor_NewEvent_NotAnchoredUntilNextRun(t *testing.T) {
	e := newEnv(t)
	a := e.anchors(nil)
	d := e.open()
	e.runAll(a)
	if _, err := e.cases.Withdraw(context.Background(), d.buyer, d.caseNo); err != nil {
		t.Fatal(err)
	}
	p := e.proof(a, d.caseNo)
	if chain, merkle := checkProof(t, p); !chain || merkle || p.Events[len(p.Events)-1].Anchor != nil {
		t.Fatalf("new event: chain ok, not anchored yet: chain=%v merkle=%v", chain, merkle)
	}
	e.runAll(a)
	if chain, merkle := checkProof(t, e.proof(a, d.caseNo)); !chain || !merkle {
		t.Fatal("next run anchors it")
	}
}

func TestAnchor_Confirmed_RecordedOnce_ForeignIgnored(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	d := e.open()
	a := e.anchors(nil)
	e.runAll(a)
	an := e.proof(a, d.caseNo).Events[0].Anchor

	if err := a.ApplyConfirmed(ctx, confirmPayload(an.BatchID, "0x"+an.MerkleRoot, hash64("a"))); err != nil {
		t.Fatal(err)
	}
	// a redelivered request anchored twice; the second confirmation changes nothing
	if err := a.ApplyConfirmed(ctx, confirmPayload(an.BatchID, "0x"+an.MerkleRoot, hash64("b"))); err != nil {
		t.Fatal(err)
	}
	got := e.proof(a, d.caseNo).Events[0].Anchor
	if got.Status != "ANCHORED" || got.TxHash != hash64("a") || got.BlockNumber != 42 || got.ChainID != 43113 ||
		got.ExplorerURL != "https://testnet.snowtrace.io/tx/"+hash64("a") ||
		got.AnchoredBy != "0x23618e81e3f5cdf7f54c3d65f7fbc0abf5b21e8f" {
		t.Fatalf("anchored once with the first tx: %+v", got)
	}
	// a failure arriving late cannot undo it
	fail, _ := json.Marshal(map[string]any{"batch_id": an.BatchID, "merkle_root": "0x" + an.MerkleRoot, "reason": "TX_TIMEOUT"})
	if err := a.ApplyFailed(ctx, fail); err != nil || e.proof(a, d.caseNo).Events[0].Anchor.Status != "ANCHORED" {
		t.Fatalf("late failure must not un-anchor: %v", err)
	}
	// escrow's batches share the topics: unknown ids are dropped quietly
	foreign := uuid.NewString()
	if err := a.ApplyConfirmed(ctx, confirmPayload(foreign, hash64("c"), hash64("d"))); err != nil {
		t.Fatal(err)
	}
	fail, _ = json.Marshal(map[string]any{"batch_id": foreign, "merkle_root": hash64("c"), "reason": "TX_TIMEOUT"})
	if err := a.ApplyFailed(ctx, fail); err != nil {
		t.Fatal(err)
	}
	// a tx carrying another root does not anchor a batch
	d2 := e.open()
	e.runAll(a)
	an2 := e.proof(a, d2.caseNo).Events[0].Anchor
	if err := a.ApplyConfirmed(ctx, confirmPayload(an2.BatchID, hash64("e"), hash64("f"))); err != nil ||
		e.proof(a, d2.caseNo).Events[0].Anchor.Status != "PENDING" {
		t.Fatalf("other root: %v", err)
	}
	for _, bad := range []string{`{`, `{"batch_id":"x","merkle_root":"0x00"}`} {
		if err := a.ApplyConfirmed(ctx, []byte(bad)); err == nil {
			t.Fatalf("bad payload accepted: %s", bad)
		}
		if err := a.ApplyFailed(ctx, []byte(bad)); err == nil {
			t.Fatalf("bad failure accepted: %s", bad)
		}
	}
	if err := a.ApplyConfirmed(ctx, confirmPayload(an2.BatchID, "0x"+an2.MerkleRoot, "0xnope")); err == nil {
		t.Fatal("bad tx hash accepted")
	}
}

// The RPC is down → the batch fails, the case is untouched, and the worker
// requests the batch again after ANCHOR_RETRY_AFTER.
func TestAnchor_Failed_RetriedLater(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	d := e.open()
	a := e.anchors(nil)
	e.runAll(a)
	an := e.proof(a, d.caseNo).Events[0].Anchor
	fail, _ := json.Marshal(map[string]any{"batch_id": an.BatchID, "merkle_root": "0x" + an.MerkleRoot,
		"reason": "SEND_FAILED: connection refused"})
	if err := a.ApplyFailed(ctx, fail); err != nil {
		t.Fatal(err)
	}
	if got := e.proof(a, d.caseNo).Events[0].Anchor.Status; got != "FAILED" {
		t.Fatalf("status %s, want FAILED", got)
	}
	if _, err := e.cases.Withdraw(ctx, d.buyer, d.caseNo); err != nil {
		t.Fatalf("anchoring must not block the case: %v", err)
	}
	e.runAll(a) // not stale yet
	if e.batchRequests(an.BatchID) != 1 {
		t.Fatal("retried before ANCHOR_RETRY_AFTER")
	}
	e.runAll(e.anchors(func() time.Time { return time.Now().Add(16 * time.Minute) }))
	if e.batchRequests(an.BatchID) != 2 || e.count(`SELECT count(*) FROM dispute.anchor_batches
		WHERE id = $1 AND status = 'PENDING' AND attempts = 2`, an.BatchID) != 1 {
		t.Fatal("stale failed batch must be requested again")
	}
	if chain, merkle := checkProof(t, e.proof(a, d.caseNo)); !chain || !merkle {
		t.Fatalf("chain=%v merkle=%v", chain, merkle)
	}
}

// spec test 26: editing a case_event in the DB makes the proof fail.
func TestAnchor_EventEditedInDB_ProofFails(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	d := e.open()
	if _, err := e.cases.Withdraw(ctx, d.buyer, d.caseNo); err != nil {
		t.Fatal(err)
	}
	a := e.anchors(nil)
	e.runAll(a)
	id := e.get(d.caseNo).ID
	edit := func(sql string) {
		t.Helper()
		if _, err := e.pool.Exec(ctx, `ALTER TABLE dispute.case_events DISABLE TRIGGER case_events_append_only`); err != nil {
			t.Fatal(err)
		}
		defer e.pool.Exec(ctx, `ALTER TABLE dispute.case_events ENABLE TRIGGER case_events_append_only`) //nolint:errcheck
		if _, err := e.pool.Exec(ctx, sql, id); err != nil {
			t.Fatal(err)
		}
	}

	edit(`UPDATE dispute.case_events SET actor_role = 'admin' WHERE case_id = $1 AND seq = 2`)
	if chain, _ := checkProof(t, e.proof(a, d.caseNo)); chain {
		t.Fatal("edited field must break the hash chain")
	}
	// a careful forger also rewrites the hash: the chain holds, the Merkle root does not
	evs, _ := e.store.Events(ctx, id)
	forged := hex.EncodeToString(EventHash(evs[0].EventHash, evs[1]))
	edit(`UPDATE dispute.case_events SET event_hash = decode('` + forged + `', 'hex') WHERE case_id = $1 AND seq = 2`)
	if chain, merkle := checkProof(t, e.proof(a, d.caseNo)); !chain || merkle {
		t.Fatalf("rewritten hash: chain=%v (want true) merkle=%v (want false)", chain, merkle)
	}
}
