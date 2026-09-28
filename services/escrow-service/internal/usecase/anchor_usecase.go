package usecase

import (
	"context"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/queue"
	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/repository"
)

// Anchoring topics (blockchain-service internal/anchor).
const (
	TopicAnchorRequested = "anchor.requested"
	TopicAnchorConfirmed = "anchor.confirmed"
	TopicAnchorFailed    = "anchor.failed"
)

// ponytail: one batch per run; raise or loop when events per interval exceed it.
const anchorBatchMax = 10000

// AnchorUsecase batches order event hashes into Merkle roots that
// blockchain-service writes on chain (spec §8), and serves public proofs.
// Nothing in the money flow waits on it: a failed or slow anchor only leaves
// the batch PENDING/FAILED until the next retry.
type AnchorUsecase struct {
	store       *repository.Store
	retryAfter  time.Duration
	explorerURL string
	now         func() time.Time
}

// NewAnchorUsecase returns an AnchorUsecase. Batches not anchored retryAfter
// after their last request are requested again.
func NewAnchorUsecase(store *repository.Store, retryAfter time.Duration, explorerURL string) *AnchorUsecase {
	return &AnchorUsecase{store: store, retryAfter: retryAfter, explorerURL: strings.TrimRight(explorerURL, "/"), now: time.Now}
}

type anchorRequested struct {
	EventID       string `json:"event_id"`
	SchemaVersion int    `json:"schema_version"`
	BatchID       string `json:"batch_id"`
	MerkleRoot    string `json:"merkle_root"`
	LeafCount     int    `json:"leaf_count"`
}

func requestAnchor(ctx context.Context, tx *repository.Tx, b entity.AnchorBatch) error {
	return enqueue(ctx, tx, TopicAnchorRequested, anchorRequested{EventID: uuid.NewString(), SchemaVersion: eventSchemaVersion,
		BatchID: b.ID.String(), MerkleRoot: "0x" + hex.EncodeToString(b.MerkleRoot), LeafCount: b.LeafCount})
}

// Run re-requests stale batches, then batches every event not anchored yet.
// It returns how many batches were requested (worker job).
func (u *AnchorUsecase) Run(ctx context.Context) (int, error) {
	now := u.now().UTC()
	stale, err := u.store.StaleAnchorBatches(ctx, now.Add(-u.retryAfter), 20)
	if err != nil {
		return 0, fmt.Errorf("AnchorUsecase.Run: %w", err)
	}
	n := 0
	for _, id := range stale {
		err := u.store.InTx(ctx, func(tx *repository.Tx) error {
			b, err := tx.RerequestAnchorBatch(ctx, id, now)
			if err != nil {
				return err
			}
			return requestAnchor(ctx, tx, b)
		})
		switch {
		case errors.Is(err, repository.ErrNotFound): // anchored meanwhile
		case err != nil:
			return n, fmt.Errorf("AnchorUsecase.Run: retry %s: %w", id, err)
		default:
			n++
		}
	}
	created := false
	err = u.store.InTx(ctx, func(tx *repository.Tx) error {
		if err := tx.LockAnchoring(ctx); err != nil {
			return err
		}
		leaves, err := tx.UnanchoredEvents(ctx, anchorBatchMax)
		if err != nil || len(leaves) == 0 {
			return err
		}
		hashes, ids := make([][]byte, len(leaves)), make([]uuid.UUID, len(leaves))
		for i, l := range leaves {
			hashes[i], ids[i] = l.EventHash, l.EventID
		}
		root, _ := MerkleRootAndProofs(hashes)
		b := entity.AnchorBatch{ID: uuid.New(), MerkleRoot: root, LeafCount: len(leaves), RequestedAt: now}
		if err := tx.InsertAnchorBatch(ctx, b, ids); err != nil {
			return err
		}
		created = true
		return requestAnchor(ctx, tx, b)
	})
	if err != nil {
		return n, fmt.Errorf("AnchorUsecase.Run: %w", err)
	}
	if created {
		n++
	}
	return n, nil
}

// anchorResult is anchor.confirmed / anchor.failed from blockchain-service.
type anchorResult struct {
	BatchID     string `json:"batch_id"`
	MerkleRoot  string `json:"merkle_root"`
	ChainID     int64  `json:"chain_id"`
	TxHash      string `json:"tx_hash"`
	From        string `json:"from"`
	BlockNumber int64  `json:"block_number"`
	Reason      string `json:"reason"`
}

func parseAnchorResult(payload []byte) (anchorResult, uuid.UUID, []byte, error) {
	var r anchorResult
	if err := json.Unmarshal(payload, &r); err != nil {
		return r, uuid.Nil, nil, fmt.Errorf("%w: bad payload", queue.ErrPermanent)
	}
	id, err := uuid.Parse(r.BatchID)
	root, rerr := hex.DecodeString(strings.TrimPrefix(r.MerkleRoot, "0x"))
	if err != nil || rerr != nil || len(root) != 32 {
		return r, uuid.Nil, nil, fmt.Errorf("%w: bad batch id or root", queue.ErrPermanent)
	}
	return r, id, root, nil
}

// ApplyConfirmed records the anchor tx of a batch. A duplicate confirmation
// (redelivered request sent a second tx) or a root that does not match the
// stored batch changes nothing.
func (u *AnchorUsecase) ApplyConfirmed(ctx context.Context, payload []byte) error {
	r, id, root, err := parseAnchorResult(payload)
	if err != nil || !txHashRe.MatchString(r.TxHash) {
		return fmt.Errorf("AnchorUsecase.ApplyConfirmed: %w", errors.Join(err, queue.ErrPermanent))
	}
	at := u.now().UTC()
	ok, err := u.store.MarkAnchored(ctx, entity.AnchorBatch{ID: id, MerkleRoot: root, ChainID: r.ChainID,
		TxHash: strings.ToLower(r.TxHash), BlockNumber: r.BlockNumber, AnchoredBy: strings.ToLower(r.From), AnchoredAt: &at})
	if err != nil {
		return fmt.Errorf("AnchorUsecase.ApplyConfirmed: %w", err)
	}
	if !ok {
		log.Printf("anchor: confirmation for batch %s ignored (already anchored, unknown or root mismatch)", id)
	}
	return nil
}

// ApplyFailed marks a pending batch FAILED; the worker requests it again.
func (u *AnchorUsecase) ApplyFailed(ctx context.Context, payload []byte) error {
	r, id, _, err := parseAnchorResult(payload)
	if err != nil {
		return fmt.Errorf("AnchorUsecase.ApplyFailed: %w", err)
	}
	log.Printf("anchor: batch %s failed: %s", id, r.Reason)
	if err := u.store.MarkAnchorFailed(ctx, id, r.Reason); err != nil {
		return fmt.Errorf("AnchorUsecase.ApplyFailed: %w", err)
	}
	return nil
}

// --- public proof (hashes only, no PII)

// ProofEvent is one order event exactly as it was hashed.
type ProofEvent struct {
	Seq          int          `json:"seq"`
	FromStatus   string       `json:"from_status"`
	ToStatus     string       `json:"to_status"`
	Actor        string       `json:"actor"`
	EvidenceHash string       `json:"evidence_hash"`
	CreatedAt    string       `json:"created_at"`
	EventHash    string       `json:"event_hash"`
	Anchor       *EventAnchor `json:"anchor"` // null until batched
}

// EventAnchor is where an event's hash sits in an anchored Merkle root.
type EventAnchor struct {
	BatchID     string      `json:"batch_id"`
	Status      string      `json:"status"`
	MerkleRoot  string      `json:"merkle_root"`
	LeafIndex   int         `json:"leaf_index"`
	LeafCount   int         `json:"leaf_count"`
	Proof       []ProofNode `json:"proof"`
	ChainID     int64       `json:"chain_id,omitempty"`
	TxHash      string      `json:"tx_hash,omitempty"`
	BlockNumber int64       `json:"block_number,omitempty"`
	AnchoredBy  string      `json:"anchored_by,omitempty"`
	ExplorerURL string      `json:"explorer_url,omitempty"`
}

// ProofNode is a sibling hash; Side is where it sits ("left" | "right").
type ProofNode struct {
	Hash string `json:"hash"`
	Side string `json:"side"`
}

// Proof is everything needed to check an order's history independently.
type Proof struct {
	OrderID string       `json:"order_id"`
	Scheme  string       `json:"scheme"`
	Events  []ProofEvent `json:"events"`
}

const proofScheme = "event_hash=sha256(prev||canonical_json); leaf=sha256(0x00||event_hash); node=sha256(0x01||l||r); odd node promoted"

// Proof returns an order's events with the Merkle proof of each anchored one.
// The proof is rebuilt from the stored event hashes but the root is the one
// stored at batching time, so an edited event fails verification.
func (u *AnchorUsecase) Proof(ctx context.Context, orderID uuid.UUID) (*Proof, error) {
	rows, err := u.store.OrderProof(ctx, orderID)
	if err != nil {
		return nil, fmt.Errorf("AnchorUsecase.Proof: %w", err)
	}
	if len(rows) == 0 {
		return nil, ErrNotFound
	}
	trees := map[uuid.UUID][][]ProofStep{}
	p := &Proof{OrderID: orderID.String(), Scheme: proofScheme, Events: make([]ProofEvent, 0, len(rows))}
	for _, r := range rows {
		e := r.Event
		pe := ProofEvent{Seq: e.Seq, FromStatus: string(e.FromStatus), ToStatus: string(e.ToStatus), Actor: string(e.Actor),
			EvidenceHash: hex.EncodeToString(e.EvidenceHash), CreatedAt: e.CreatedAt.UTC().Format(time.RFC3339Nano),
			EventHash: hex.EncodeToString(e.EventHash)}
		if b := r.Batch; b != nil {
			proofs, ok := trees[b.ID]
			if !ok {
				hs, err := u.store.BatchLeafHashes(ctx, b.ID)
				if err != nil {
					return nil, fmt.Errorf("AnchorUsecase.Proof: %w", err)
				}
				_, proofs = MerkleRootAndProofs(hs)
				trees[b.ID] = proofs
			}
			a := &EventAnchor{BatchID: b.ID.String(), Status: b.Status, MerkleRoot: hex.EncodeToString(b.MerkleRoot),
				LeafIndex: r.LeafIndex, LeafCount: b.LeafCount, Proof: []ProofNode{}}
			if r.LeafIndex >= len(proofs) { // leaves out of step with the batch: cannot prove
				return nil, fmt.Errorf("AnchorUsecase.Proof: batch %s has no leaf %d", b.ID, r.LeafIndex)
			}
			for _, s := range proofs[r.LeafIndex] {
				side := "right"
				if s.Left {
					side = "left"
				}
				a.Proof = append(a.Proof, ProofNode{Hash: hex.EncodeToString(s.Hash), Side: side})
			}
			if b.Status == "ANCHORED" {
				a.ChainID, a.TxHash, a.BlockNumber, a.AnchoredBy = b.ChainID, b.TxHash, b.BlockNumber, b.AnchoredBy
				a.ExplorerURL = u.explorerURL + "/tx/" + b.TxHash
			}
			pe.Anchor = a
		}
		p.Events = append(p.Events, pe)
	}
	return p, nil
}
