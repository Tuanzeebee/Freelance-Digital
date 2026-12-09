package usecase

import (
	"context"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"regexp"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/evidence"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/queue"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/repository"
)

// Anchoring of evidence receipts (spec §6): the same anchor.requested → anchor.confirmed flow as
// escrow, dispute and job-service. Nothing waits on it; a slow or failed anchor only leaves a batch
// PENDING or FAILED until it is requested again.
const (
	TopicAnchorRequested = "anchor.requested"
	TopicAnchorConfirmed = "anchor.confirmed"
	TopicAnchorFailed    = "anchor.failed"
	anchorBatchMax       = 10000
	anchorStaleMax       = 20
)

var anchorTxRe = regexp.MustCompile(`^0x[0-9a-fA-F]{64}$`)

// EvidenceAnchor batches unanchored receipts into Merkle roots and records the anchor results.
type EvidenceAnchor struct {
	evidence   repository.EvidenceRepository
	retryAfter time.Duration
	now        func() time.Time
}

// NewEvidenceAnchor returns an EvidenceAnchor; a batch not anchored retryAfter after its last
// request is requested again.
func NewEvidenceAnchor(ev repository.EvidenceRepository, retryAfter time.Duration) *EvidenceAnchor {
	return &EvidenceAnchor{evidence: ev, retryAfter: retryAfter,
		now: func() time.Time { return time.Now().UTC().Truncate(time.Microsecond) }}
}

func anchorRequest(b entity.AnchorBatch) repository.OutboxEvent {
	return platformEvent(TopicAnchorRequested, map[string]any{
		"event_id": uuid.NewString(), "schema_version": 1, "batch_id": b.ID.String(),
		"merkle_root": "0x" + hex.EncodeToString(b.MerkleRoot), "leaf_count": b.LeafCount,
	})
}

func merkleRoot(hashes [][]byte) []byte {
	root, _ := evidence.RootAndProofs(hashes)
	return root
}

// Run is one round: request stale batches again, then batch every receipt not anchored yet.
// It returns how many batches were requested.
func (u *EvidenceAnchor) Run(ctx context.Context) (int, error) {
	now := u.now()
	stale, err := u.evidence.StaleAnchorBatches(ctx, now.Add(-u.retryAfter), anchorStaleMax)
	if err != nil {
		return 0, fmt.Errorf("EvidenceAnchor.Run: %w", err)
	}
	n := 0
	for _, id := range stale {
		err := u.evidence.RerequestAnchorBatch(ctx, id, now, anchorRequest)
		switch {
		case errors.Is(err, repository.ErrNotFound): // anchored meanwhile
		case err != nil:
			return n, fmt.Errorf("EvidenceAnchor.Run: retry %s: %w", id, err)
		default:
			n++
		}
	}
	created, err := u.evidence.CreateAnchorBatch(ctx, anchorBatchMax, now, merkleRoot, anchorRequest)
	if err != nil {
		return n, fmt.Errorf("EvidenceAnchor.Run: %w", err)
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

// ApplyConfirmed records the anchor tx of a batch. Another service's batch, a duplicate
// confirmation or a root that does not match change nothing.
func (u *EvidenceAnchor) ApplyConfirmed(ctx context.Context, payload []byte) error {
	r, id, root, err := parseAnchorResult(payload)
	if err == nil && !anchorTxRe.MatchString(r.TxHash) {
		err = fmt.Errorf("%w: bad tx hash", queue.ErrPermanent)
	}
	if err != nil {
		return fmt.Errorf("EvidenceAnchor.ApplyConfirmed: %w", err)
	}
	at := u.now()
	if _, err := u.evidence.MarkAnchored(ctx, entity.AnchorBatch{ID: id, MerkleRoot: root, ChainID: r.ChainID,
		TxHash: strings.ToLower(r.TxHash), BlockNumber: r.BlockNumber, AnchoredBy: strings.ToLower(r.From), AnchoredAt: &at}); err != nil {
		return fmt.Errorf("EvidenceAnchor.ApplyConfirmed: %w", err)
	}
	return nil
}

// ApplyFailed marks a pending batch FAILED; the next round past retryAfter requests it again.
func (u *EvidenceAnchor) ApplyFailed(ctx context.Context, payload []byte) error {
	r, id, _, err := parseAnchorResult(payload)
	if err != nil {
		return fmt.Errorf("EvidenceAnchor.ApplyFailed: %w", err)
	}
	ok, err := u.evidence.MarkAnchorFailed(ctx, id, r.Reason)
	if err != nil {
		return fmt.Errorf("EvidenceAnchor.ApplyFailed: %w", err)
	}
	if ok {
		log.Printf("evidence anchor: batch %s failed: %s", id, r.Reason)
	}
	return nil
}
