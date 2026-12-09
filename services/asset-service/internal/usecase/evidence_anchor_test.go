package usecase

import (
	"bytes"
	"context"
	"encoding/hex"
	"encoding/json"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/evidence"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/repository"
)

// --- anchoring half of fakeEvidenceRepo

type fakeBatch struct {
	b      entity.AnchorBatch
	leaves []uuid.UUID
}

func (f *fakeEvidenceRepo) anchored(id uuid.UUID) bool {
	for _, b := range f.batches {
		for _, l := range b.leaves {
			if l == id {
				return true
			}
		}
	}
	return false
}

func (f *fakeEvidenceRepo) CreateAnchorBatch(_ context.Context, limit int, now time.Time, root func([][]byte) []byte,
	msg func(entity.AnchorBatch) repository.OutboxEvent) (bool, error) {
	var ids []uuid.UUID
	var hashes [][]byte
	for _, list := range f.receipts {
		for _, r := range list {
			if !f.anchored(r.ID) && len(ids) < limit {
				ids, hashes = append(ids, r.ID), append(hashes, r.EventHash)
			}
		}
	}
	if len(ids) == 0 {
		return false, nil
	}
	b := entity.AnchorBatch{ID: uuid.New(), MerkleRoot: root(hashes), LeafCount: len(ids), Status: "PENDING", RequestedAt: now}
	f.batches = append(f.batches, &fakeBatch{b: b, leaves: ids})
	f.sent = append(f.sent, msg(b))
	return true, nil
}

func (f *fakeEvidenceRepo) StaleAnchorBatches(_ context.Context, before time.Time, _ int) ([]uuid.UUID, error) {
	var out []uuid.UUID
	for _, b := range f.batches {
		if b.b.Status != "ANCHORED" && b.b.RequestedAt.Before(before) {
			out = append(out, b.b.ID)
		}
	}
	return out, nil
}

func (f *fakeEvidenceRepo) RerequestAnchorBatch(_ context.Context, id uuid.UUID, now time.Time, msg func(entity.AnchorBatch) repository.OutboxEvent) error {
	for _, b := range f.batches {
		if b.b.ID == id && b.b.Status != "ANCHORED" {
			b.b.Status, b.b.RequestedAt = "PENDING", now
			f.sent = append(f.sent, msg(b.b))
			return nil
		}
	}
	return repository.ErrNotFound
}

func (f *fakeEvidenceRepo) MarkAnchored(_ context.Context, x entity.AnchorBatch) (bool, error) {
	for _, b := range f.batches {
		if b.b.ID == x.ID && bytes.Equal(b.b.MerkleRoot, x.MerkleRoot) && b.b.Status != "ANCHORED" {
			root := b.b.MerkleRoot
			b.b = x
			b.b.MerkleRoot, b.b.LeafCount, b.b.Status = root, len(b.leaves), "ANCHORED"
			return true, nil
		}
	}
	return false, nil
}

func (f *fakeEvidenceRepo) MarkAnchorFailed(_ context.Context, id uuid.UUID, _ string) (bool, error) {
	for _, b := range f.batches {
		if b.b.ID == id && b.b.Status == "PENDING" {
			b.b.Status = "FAILED"
			return true, nil
		}
	}
	return false, nil
}

func (f *fakeEvidenceRepo) ReceiptAnchors(_ context.Context, assetID uuid.UUID) (map[uuid.UUID]*entity.ReceiptAnchor, error) {
	hashOf := map[uuid.UUID][]byte{}
	for _, list := range f.receipts {
		for _, r := range list {
			hashOf[r.ID] = r.EventHash
		}
	}
	out := map[uuid.UUID]*entity.ReceiptAnchor{}
	for _, r := range f.receipts[assetID] {
		for _, b := range f.batches {
			for i, l := range b.leaves {
				if l == r.ID {
					a := &entity.ReceiptAnchor{Batch: b.b, LeafIndex: i}
					for _, x := range b.leaves {
						a.Leaves = append(a.Leaves, hashOf[x])
					}
					out[r.ID] = a
				}
			}
		}
	}
	return out, nil
}

// --- tests

func anchorFixture(t *testing.T) (*evidenceFixture, *EvidenceAnchor, uuid.UUID) {
	t.Helper()
	f := newEvidenceFixture(t)
	id := f.sealed(t)
	if err := f.handle(id); err != nil {
		t.Fatal(err)
	}
	return f, NewEvidenceAnchor(f.repo, 30*time.Minute), id
}

func requested(t *testing.T, e repository.OutboxEvent) map[string]any {
	t.Helper()
	if e.RoutingKey != TopicAnchorRequested || e.Exchange != repository.ExchangePlatformEvents {
		t.Fatalf("event %s on %s", e.RoutingKey, e.Exchange)
	}
	b, _ := json.Marshal(e.Payload)
	var m map[string]any
	_ = json.Unmarshal(b, &m)
	return m
}

func confirmed(batch entity.AnchorBatch, root []byte) []byte {
	b, _ := json.Marshal(map[string]any{"batch_id": batch.ID.String(), "merkle_root": "0x" + hex.EncodeToString(root),
		"chain_id": 43113, "tx_hash": "0x" + strings.Repeat("ab", 32), "from": "0xAbC", "block_number": 7})
	return b
}

func TestAnchor_BatchesUnanchoredReceipts(t *testing.T) {
	f, an, id := anchorFixture(t)
	n, err := an.Run(context.Background())
	if err != nil || n != 1 || len(f.repo.sent) != 1 {
		t.Fatalf("n=%d err=%v sent=%d", n, err, len(f.repo.sent))
	}
	var hashes [][]byte
	for _, r := range f.repo.receipts[id] {
		hashes = append(hashes, r.EventHash)
	}
	root, _ := evidence.RootAndProofs(hashes)
	m := requested(t, f.repo.sent[0])
	if m["merkle_root"] != "0x"+hex.EncodeToString(root) || m["leaf_count"] != float64(2) || m["batch_id"] == "" || m["schema_version"] != float64(1) {
		t.Fatalf("anchor.requested %+v", m)
	}
}

func TestAnchor_NoReceipts_NoBatch(t *testing.T) {
	an := NewEvidenceAnchor(newFakeEvidenceRepo(), 30*time.Minute)
	if n, err := an.Run(context.Background()); n != 0 || err != nil {
		t.Fatalf("%d %v", n, err)
	}
}

func TestAnchor_ForeignBatch_IgnoredNoError(t *testing.T) {
	f, an, _ := anchorFixture(t)
	if _, err := an.Run(context.Background()); err != nil {
		t.Fatal(err)
	}
	foreign := entity.AnchorBatch{ID: uuid.New()}
	if err := an.ApplyConfirmed(context.Background(), confirmed(foreign, make([]byte, 32))); err != nil {
		t.Fatalf("escrow's confirmation made an error: %v", err)
	}
	if err := an.ApplyFailed(context.Background(), confirmed(foreign, make([]byte, 32))); err != nil {
		t.Fatalf("escrow's failure made an error: %v", err)
	}
	if f.repo.batches[0].b.Status != "PENDING" {
		t.Fatal("our batch changed")
	}
}

func TestAnchor_RootMismatch_Ignored(t *testing.T) {
	f, an, _ := anchorFixture(t)
	_, _ = an.Run(context.Background())
	if err := an.ApplyConfirmed(context.Background(), confirmed(f.repo.batches[0].b, bytes.Repeat([]byte{9}, 32))); err != nil {
		t.Fatal(err)
	}
	if f.repo.batches[0].b.Status == "ANCHORED" {
		t.Fatal("a confirmation for another root anchored our batch")
	}
}

func TestAnchor_Confirmed_RecordsTx_DuplicateNoChange(t *testing.T) {
	f, an, _ := anchorFixture(t)
	_, _ = an.Run(context.Background())
	b := f.repo.batches[0].b
	if err := an.ApplyConfirmed(context.Background(), confirmed(b, b.MerkleRoot)); err != nil {
		t.Fatal(err)
	}
	got := f.repo.batches[0].b
	if got.Status != "ANCHORED" || got.TxHash != "0x"+strings.Repeat("ab", 32) || got.AnchoredBy != "0xabc" || got.ChainID != 43113 || got.AnchoredAt == nil {
		t.Fatalf("%+v", got)
	}
	if err := an.ApplyConfirmed(context.Background(), confirmed(b, b.MerkleRoot)); err != nil {
		t.Fatalf("duplicate: %v", err)
	}
	if n, _ := an.Run(context.Background()); n != 0 {
		t.Fatal("anchored receipts batched or requested again")
	}
}

func TestAnchor_BadPayload_Permanent(t *testing.T) {
	_, an, _ := anchorFixture(t)
	for _, p := range []string{`{`, `{"batch_id":"x","merkle_root":"0x00"}`} {
		if err := an.ApplyConfirmed(context.Background(), []byte(p)); err == nil {
			t.Errorf("%s accepted", p)
		}
	}
	bad, _ := json.Marshal(map[string]any{"batch_id": uuid.NewString(), "merkle_root": "0x" + strings.Repeat("00", 32), "tx_hash": "nope"})
	if err := an.ApplyConfirmed(context.Background(), bad); err == nil {
		t.Error("bad tx hash accepted")
	}
}

func TestAnchor_Failed_RequestedAgainAfterRetry(t *testing.T) {
	f, an, _ := anchorFixture(t)
	start := time.Now()
	an.now = func() time.Time { return start }
	_, _ = an.Run(context.Background())
	b := f.repo.batches[0].b
	if err := an.ApplyFailed(context.Background(), confirmed(b, b.MerkleRoot)); err != nil {
		t.Fatal(err)
	}
	if n, _ := an.Run(context.Background()); n != 0 || len(f.repo.sent) != 1 {
		t.Fatal("re-requested before the retry delay")
	}
	an.now = func() time.Time { return start.Add(31 * time.Minute) }
	if n, err := an.Run(context.Background()); err != nil || n != 1 || len(f.repo.sent) != 2 || f.repo.batches[0].b.Status != "PENDING" {
		t.Fatalf("n=%d err=%v sent=%d status=%s", n, err, len(f.repo.sent), f.repo.batches[0].b.Status)
	}
}

func TestAnchor_ProofVerifiesAgainstRoot(t *testing.T) {
	f, an, id := anchorFixture(t)
	_, _ = an.Run(context.Background())
	anc, _ := f.repo.ReceiptAnchors(context.Background(), id)
	for _, r := range f.repo.receipts[id] {
		a := anc[r.ID]
		_, proofs := evidence.RootAndProofs(a.Leaves)
		if !evidence.VerifyProof(r.EventHash, proofs[a.LeafIndex], a.Batch.MerkleRoot) {
			t.Fatalf("receipt %d does not prove into its batch root", r.Seq)
		}
	}
}
