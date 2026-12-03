package repository

import (
	"bytes"
	"context"
	"crypto/sha256"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
)

// rootOf is a stand-in for the Merkle root: the repository only stores what it is given.
func rootOf(hashes [][]byte) []byte {
	h := sha256.New()
	for _, x := range hashes {
		h.Write(x)
	}
	return h.Sum(nil)
}

func anchorMsg(b entity.AnchorBatch) OutboxEvent {
	return OutboxEvent{Exchange: ExchangePlatformEvents, RoutingKey: "anchor.requested",
		Payload: map[string]any{"batch_id": b.ID.String(), "k": "anchor-it-" + b.ID.String()}}
}

// drain batches everything unanchored left over by other tests, so each test starts clean.
func drain(t *testing.T, ev EvidenceRepository) {
	t.Helper()
	for {
		ok, err := ev.CreateAnchorBatch(context.Background(), 10000, time.Now(), rootOf, anchorMsg)
		if err != nil {
			t.Fatal(err)
		}
		if !ok {
			return
		}
	}
}

func TestAnchorBatch_TakesUnanchoredOnceAndQueuesRequest(t *testing.T) {
	pool := testPool(t)
	ev := NewEvidenceRepository(pool)
	drain(t, ev)
	a := sealedAsset(t, NewAssetRepository(pool), uuid.New())
	r1, _, _ := appendReceipt(ev, a, entity.LevelIntegrity, "")
	r2, _, _ := appendReceipt(ev, a, entity.LevelChecks, "")
	var batch entity.AnchorBatch
	ok, err := ev.CreateAnchorBatch(context.Background(), 10000, time.Now(), rootOf, func(b entity.AnchorBatch) OutboxEvent {
		batch = b
		return anchorMsg(b)
	})
	if err != nil || !ok || batch.LeafCount != 2 || !bytes.Equal(batch.MerkleRoot, rootOf([][]byte{r1.EventHash, r2.EventHash})) {
		t.Fatalf("ok=%v err=%v batch=%+v", ok, err, batch)
	}
	if pendingOutbox(t, pool, "anchor-it-"+batch.ID.String()) != 1 {
		t.Fatal("anchor.requested not queued with the batch")
	}
	if ok, _ := ev.CreateAnchorBatch(context.Background(), 10000, time.Now(), rootOf, anchorMsg); ok {
		t.Fatal("anchored receipts were batched again")
	}
	anc, err := ev.ReceiptAnchors(context.Background(), a.ID)
	if err != nil || anc[r2.ID] == nil || anc[r2.ID].LeafIndex != 1 || len(anc[r2.ID].Leaves) != 2 || anc[r1.ID].Batch.ID != batch.ID {
		t.Fatalf("%v %+v", err, anc)
	}
}

func TestAnchorBatch_MarkAnchored_RootMustMatch_OnceOnly(t *testing.T) {
	pool := testPool(t)
	ev := NewEvidenceRepository(pool)
	drain(t, ev)
	a := sealedAsset(t, NewAssetRepository(pool), uuid.New())
	appendReceipt(ev, a, entity.LevelChecks, "")
	var batch entity.AnchorBatch
	if _, err := ev.CreateAnchorBatch(context.Background(), 10000, time.Now(), rootOf, func(b entity.AnchorBatch) OutboxEvent { batch = b; return anchorMsg(b) }); err != nil {
		t.Fatal(err)
	}
	at := time.Now()
	wrong := batch
	wrong.MerkleRoot, wrong.TxHash, wrong.AnchoredAt = make([]byte, 32), "0x"+string(bytes.Repeat([]byte("a"), 64)), &at
	if ok, err := ev.MarkAnchored(context.Background(), wrong); err != nil || ok {
		t.Fatalf("wrong root accepted: %v %v", ok, err)
	}
	good := batch
	good.TxHash, good.ChainID, good.AnchoredBy, good.AnchoredAt = wrong.TxHash, 43113, "0xabc", &at
	if ok, err := ev.MarkAnchored(context.Background(), good); err != nil || !ok {
		t.Fatalf("confirm: %v %v", ok, err)
	}
	if ok, _ := ev.MarkAnchored(context.Background(), good); ok {
		t.Fatal("second confirmation changed something")
	}
	if ok, _ := ev.MarkAnchored(context.Background(), entity.AnchorBatch{ID: uuid.New(), MerkleRoot: batch.MerkleRoot, TxHash: good.TxHash, AnchoredAt: &at}); ok {
		t.Fatal("another service's batch id matched")
	}
	anc, _ := ev.ReceiptAnchors(context.Background(), a.ID)
	for _, x := range anc {
		if x.Batch.Status != "ANCHORED" || x.Batch.ChainID != 43113 || x.Batch.TxHash != good.TxHash {
			t.Fatalf("%+v", x.Batch)
		}
	}
}

func TestAnchorBatch_FailedThenStale_RequestedAgain(t *testing.T) {
	pool := testPool(t)
	ev := NewEvidenceRepository(pool)
	drain(t, ev)
	a := sealedAsset(t, NewAssetRepository(pool), uuid.New())
	appendReceipt(ev, a, entity.LevelChecks, "")
	var batch entity.AnchorBatch
	past := time.Now().Add(-time.Hour)
	if _, err := ev.CreateAnchorBatch(context.Background(), 10000, past, rootOf, func(b entity.AnchorBatch) OutboxEvent { batch = b; return anchorMsg(b) }); err != nil {
		t.Fatal(err)
	}
	if ok, err := ev.MarkAnchorFailed(context.Background(), batch.ID, "rpc down"); err != nil || !ok {
		t.Fatalf("%v %v", ok, err)
	}
	stale, err := ev.StaleAnchorBatches(context.Background(), time.Now().Add(-30*time.Minute), 20)
	found := false
	for _, id := range stale {
		found = found || id == batch.ID
	}
	if err != nil || !found {
		t.Fatalf("failed batch not stale: %v", err)
	}
	if err := ev.RerequestAnchorBatch(context.Background(), batch.ID, time.Now(), anchorMsg); err != nil {
		t.Fatal(err)
	}
	if pendingOutbox(t, pool, "anchor-it-"+batch.ID.String()) != 2 {
		t.Fatal("re-request not queued")
	}
}
