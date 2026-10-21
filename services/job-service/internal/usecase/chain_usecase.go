package usecase

import (
	"context"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"regexp"
	"sort"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/queue"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/repository"
)

// Chain building and anchoring (spec 2026-10-21-dot2 D13–D16), after dispute-service's AnchorUsecase.

// ponytail: one batch and up to chainSourceMax rows per evidence table per round; a backlog drains over
// several rounds. Loop within a round when the access log outgrows it.
const (
	chainSourceMax = 5000
	anchorBatchMax = 10000
)

var txHashRe = regexp.MustCompile(`^0x[0-9a-fA-F]{64}$`)

// ChainUsecase builds the hash chains, batches their events into Merkle roots that blockchain-service
// writes on chain, and serves the proofs. Nothing waits on it: a slow or failed anchor only leaves a
// batch PENDING or FAILED until it is requested again.
type ChainUsecase struct {
	store       *repository.Store
	retryAfter  time.Duration
	explorerURL string
	now         func() time.Time
}

// NewChainUsecase returns a ChainUsecase. Batches not anchored retryAfter after their last request are
// requested again; proofs link transactions under explorerURL.
func NewChainUsecase(store *repository.Store, retryAfter time.Duration, explorerURL string) *ChainUsecase {
	return &ChainUsecase{store: store, retryAfter: retryAfter, explorerURL: strings.TrimRight(explorerURL, "/"),
		now: func() time.Time { return time.Now().UTC().Truncate(time.Microsecond) }}
}

type anchorRequested struct {
	EventID       string `json:"event_id"`
	SchemaVersion int    `json:"schema_version"`
	BatchID       string `json:"batch_id"`
	MerkleRoot    string `json:"merkle_root"`
	LeafCount     int    `json:"leaf_count"`
}

func requestAnchor(ctx context.Context, tx *repository.Tx, b entity.AnchorBatch) error {
	payload, err := json.Marshal(anchorRequested{EventID: uuid.NewString(), SchemaVersion: eventSchemaVersion,
		BatchID: b.ID.String(), MerkleRoot: "0x" + hex.EncodeToString(b.MerkleRoot), LeafCount: b.LeafCount})
	if err != nil {
		return fmt.Errorf("requestAnchor: %w", err)
	}
	return tx.Enqueue(ctx, queue.ExchangePlatformEvents, queue.TopicAnchorRequested, payload)
}

// Run is one round: chain the new evidence rows, request stale batches again, then batch every chain
// event not anchored yet. It returns how many batches were requested.
func (u *ChainUsecase) Run(ctx context.Context) (int, error) {
	if err := u.chain(ctx); err != nil {
		return 0, fmt.Errorf("ChainUsecase.Run: %w", err)
	}
	now := u.now()
	stale, err := u.store.StaleAnchorBatches(ctx, now.Add(-u.retryAfter), 20)
	if err != nil {
		return 0, fmt.Errorf("ChainUsecase.Run: %w", err)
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
			return n, fmt.Errorf("ChainUsecase.Run: retry %s: %w", id, err)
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
		return n, fmt.Errorf("ChainUsecase.Run: %w", err)
	}
	if created {
		n++
	}
	return n, nil
}

// chain appends every evidence row not chained yet to its subject's chain, in time order.
func (u *ChainUsecase) chain(ctx context.Context) error {
	return u.store.InTx(ctx, func(tx *repository.Tx) error {
		if err := tx.LockChaining(ctx); err != nil {
			return err
		}
		srcs, err := tx.UnchainedSources(ctx, chainSourceMax)
		if err != nil {
			return err
		}
		sort.SliceStable(srcs, func(i, j int) bool {
			a, b := srcs[i], srcs[j]
			if !a.At.Equal(b.At) {
				return a.At.Before(b.At)
			}
			if a.Kind != b.Kind {
				return a.Kind < b.Kind
			}
			return a.SourceKey < b.SourceKey
		})
		type head struct {
			seq  int
			hash []byte
		}
		heads := map[string]head{}
		for _, s := range srcs {
			key := s.SubjectType + ":" + s.SubjectID.String()
			h, ok := heads[key]
			if !ok {
				if h.seq, h.hash, err = tx.ChainHead(ctx, s.SubjectType, s.SubjectID); err != nil {
					return err
				}
			}
			ph, err := payloadHash(s.Payload)
			if err != nil {
				return fmt.Errorf("source %s: %w", s.SourceKey, err)
			}
			e := entity.ChainEvent{ID: uuid.New(), SubjectType: s.SubjectType, SubjectID: s.SubjectID, Seq: h.seq + 1,
				Kind: s.Kind, SourceKey: s.SourceKey, PayloadHash: ph, PrevHash: h.hash, CreatedAt: s.At.UTC()}
			e.EventHash = ChainEventHash(h.hash, e)
			if err := tx.InsertChainEvent(ctx, &e); err != nil {
				return err
			}
			heads[key] = head{seq: e.Seq, hash: e.EventHash}
		}
		return nil
	})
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

// ApplyConfirmed records the anchor tx of a batch. Another service's batch, a duplicate confirmation
// or a root that does not match change nothing.
func (u *ChainUsecase) ApplyConfirmed(ctx context.Context, payload []byte) error {
	r, id, root, err := parseAnchorResult(payload)
	if err == nil && !txHashRe.MatchString(r.TxHash) {
		err = fmt.Errorf("%w: bad tx hash", queue.ErrPermanent)
	}
	if err != nil {
		return fmt.Errorf("ChainUsecase.ApplyConfirmed: %w", err)
	}
	at := u.now()
	if _, err := u.store.MarkAnchored(ctx, entity.AnchorBatch{ID: id, MerkleRoot: root, ChainID: r.ChainID,
		TxHash: strings.ToLower(r.TxHash), BlockNumber: r.BlockNumber, AnchoredBy: strings.ToLower(r.From), AnchoredAt: &at}); err != nil {
		return fmt.Errorf("ChainUsecase.ApplyConfirmed: %w", err)
	}
	return nil
}

// ApplyFailed marks a pending batch FAILED; the next round past retryAfter requests it again.
func (u *ChainUsecase) ApplyFailed(ctx context.Context, payload []byte) error {
	r, id, _, err := parseAnchorResult(payload)
	if err != nil {
		return fmt.Errorf("ChainUsecase.ApplyFailed: %w", err)
	}
	ok, err := u.store.MarkAnchorFailed(ctx, id, r.Reason)
	if err != nil {
		return fmt.Errorf("ChainUsecase.ApplyFailed: %w", err)
	}
	if ok {
		log.Printf("anchor: batch %s failed: %s", id, r.Reason)
	}
	return nil
}

// --- proofs (hashes only, no account ids, no content)

// ProofEvent is one chain event exactly as it was hashed (canonicalChainEvent).
type ProofEvent struct {
	Seq         int          `json:"seq"`
	Kind        string       `json:"kind"`
	PayloadHash string       `json:"payload_hash"`
	CreatedAt   string       `json:"created_at"`
	EventHash   string       `json:"event_hash"`
	Anchor      *EventAnchor `json:"anchor"` // null until batched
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

// Proof is everything needed to check one subject's history independently.
type Proof struct {
	SubjectType string       `json:"subject_type"`
	SubjectID   string       `json:"subject_id"`
	Scheme      string       `json:"scheme"`
	Events      []ProofEvent `json:"events"`
}

const proofScheme = "event_hash=sha256(prev||canonical_json{subject_type,subject_id,seq,kind,payload_hash,created_at}); " +
	"leaf=sha256(0x00||event_hash); node=sha256(0x01||l||r); odd node promoted"

// ContractProof is public: anyone with the contract id can check its anchored history.
func (u *ChainUsecase) ContractProof(ctx context.Context, id uuid.UUID) (*Proof, error) {
	if _, err := u.store.ContractByID(ctx, id); errors.Is(err, repository.ErrNotFound) {
		return nil, ErrNotFound
	} else if err != nil {
		return nil, fmt.Errorf("ChainUsecase.ContractProof: %w", err)
	}
	return u.proof(ctx, subjectContract, id)
}

// JobProof is the job's NDA and access history for its owner and moderators; it would tell anyone else
// how often an NDA job was read.
func (u *ChainUsecase) JobProof(ctx context.Context, v Viewer, jobID uuid.UUID) (*Proof, error) {
	j, err := u.store.JobByID(ctx, jobID)
	if errors.Is(err, repository.ErrNotFound) || (err == nil && j.ClientID != v.AccountID && !v.isModerator()) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("ChainUsecase.JobProof: %w", err)
	}
	return u.proof(ctx, subjectJob, jobID)
}

// proof rebuilds each batch's Merkle paths from the stored hashes, but against the root stored at
// batching time, so an edited event fails verification.
func (u *ChainUsecase) proof(ctx context.Context, subjectType string, id uuid.UUID) (*Proof, error) {
	rows, err := u.store.SubjectProof(ctx, subjectType, id)
	if err != nil {
		return nil, fmt.Errorf("ChainUsecase.proof: %w", err)
	}
	trees := map[uuid.UUID][][]ProofStep{}
	p := &Proof{SubjectType: subjectType, SubjectID: id.String(), Scheme: proofScheme, Events: make([]ProofEvent, 0, len(rows))}
	for _, r := range rows {
		e := r.Event
		pe := ProofEvent{Seq: e.Seq, Kind: e.Kind, PayloadHash: hex.EncodeToString(e.PayloadHash), CreatedAt: chainTime(e.CreatedAt),
			EventHash: hex.EncodeToString(e.EventHash)}
		if b := r.Batch; b != nil {
			proofs, ok := trees[b.ID]
			if !ok {
				hs, err := u.store.BatchLeafHashes(ctx, b.ID)
				if err != nil {
					return nil, fmt.Errorf("ChainUsecase.proof: %w", err)
				}
				_, proofs = MerkleRootAndProofs(hs)
				trees[b.ID] = proofs
			}
			if r.LeafIndex >= len(proofs) { // leaves out of step with the batch: cannot prove
				return nil, fmt.Errorf("ChainUsecase.proof: batch %s has no leaf %d", b.ID, r.LeafIndex)
			}
			a := &EventAnchor{BatchID: b.ID.String(), Status: b.Status, MerkleRoot: hex.EncodeToString(b.MerkleRoot),
				LeafIndex: r.LeafIndex, LeafCount: b.LeafCount, Proof: []ProofNode{}}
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
