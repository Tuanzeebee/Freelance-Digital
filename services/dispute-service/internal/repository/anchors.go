package repository

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/entity"
)

// LockAnchoring serializes batch creation across workers for the rest of
// the transaction (an event must land in exactly one batch).
func (t *Tx) LockAnchoring(ctx context.Context) error {
	if _, err := t.tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtext('dispute.anchor_batches'))`); err != nil {
		return fmt.Errorf("Tx.LockAnchoring: %w", err)
	}
	return nil
}

// Leaf is an event about to be anchored.
type Leaf struct {
	EventID   uuid.UUID
	EventHash []byte
}

// UnanchoredEvents returns committed case events not in any batch yet, oldest first.
func (t *Tx) UnanchoredEvents(ctx context.Context, limit int) ([]Leaf, error) {
	rows, err := t.tx.Query(ctx, `SELECT e.id, e.event_hash FROM dispute.case_events e
		WHERE NOT EXISTS (SELECT 1 FROM dispute.anchor_leaves l WHERE l.event_id = e.id)
		ORDER BY e.created_at, e.id LIMIT $1`, limit)
	if err != nil {
		return nil, fmt.Errorf("Tx.UnanchoredEvents: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (Leaf, error) {
		var l Leaf
		return l, r.Scan(&l.EventID, &l.EventHash)
	})
	if err != nil {
		return nil, fmt.Errorf("Tx.UnanchoredEvents: %w", err)
	}
	return out, nil
}

// InsertAnchorBatch stores a batch and its leaves (leaf_index = position in eventIDs).
func (t *Tx) InsertAnchorBatch(ctx context.Context, b entity.AnchorBatch, eventIDs []uuid.UUID) error {
	if _, err := t.tx.Exec(ctx, `INSERT INTO dispute.anchor_batches (id, merkle_root, leaf_count, requested_at, created_at)
		VALUES ($1,$2,$3,$4,$4)`, b.ID, b.MerkleRoot, b.LeafCount, b.RequestedAt); err != nil {
		return fmt.Errorf("Tx.InsertAnchorBatch: %w", err)
	}
	if _, err := t.tx.Exec(ctx, `INSERT INTO dispute.anchor_leaves (event_id, batch_id, leaf_index)
		SELECT e, $1, i - 1 FROM unnest($2::uuid[]) WITH ORDINALITY AS t(e, i)`, b.ID, eventIDs); err != nil {
		return fmt.Errorf("Tx.InsertAnchorBatch: leaves: %w", err)
	}
	return nil
}

const batchColumns = `id, merkle_root, leaf_count, status, attempts, requested_at, coalesce(last_error,''),
	coalesce(chain_id,0), coalesce(tx_hash,''), coalesce(block_number,0), coalesce(anchored_by,''), anchored_at`

func scanBatch(row pgx.Row) (entity.AnchorBatch, error) {
	var b entity.AnchorBatch
	err := row.Scan(&b.ID, &b.MerkleRoot, &b.LeafCount, &b.Status, &b.Attempts, &b.RequestedAt, &b.LastError,
		&b.ChainID, &b.TxHash, &b.BlockNumber, &b.AnchoredBy, &b.AnchoredAt)
	return b, err
}

// StaleAnchorBatches returns batches not anchored whose last request is
// older than before (lost message, RPC down, failed tx).
func (s *Store) StaleAnchorBatches(ctx context.Context, before time.Time, limit int) ([]uuid.UUID, error) {
	rows, err := s.pool.Query(ctx, `SELECT id FROM dispute.anchor_batches
		WHERE status <> 'ANCHORED' AND requested_at < $1 ORDER BY requested_at LIMIT $2`, before, limit)
	if err != nil {
		return nil, fmt.Errorf("Store.StaleAnchorBatches: %w", err)
	}
	ids, err := pgx.CollectRows(rows, pgx.RowTo[uuid.UUID])
	if err != nil {
		return nil, fmt.Errorf("Store.StaleAnchorBatches: %w", err)
	}
	return ids, nil
}

// RerequestAnchorBatch marks a batch requested again (ErrNotFound when it was
// anchored meanwhile) and returns it.
func (t *Tx) RerequestAnchorBatch(ctx context.Context, id uuid.UUID, now time.Time) (entity.AnchorBatch, error) {
	b, err := scanBatch(t.tx.QueryRow(ctx, `UPDATE dispute.anchor_batches SET status = 'PENDING', attempts = attempts + 1,
		requested_at = $2 WHERE id = $1 AND status <> 'ANCHORED' RETURNING `+batchColumns, id, now))
	if errors.Is(err, pgx.ErrNoRows) {
		return b, fmt.Errorf("Tx.RerequestAnchorBatch: %w", ErrNotFound)
	}
	if err != nil {
		return b, fmt.Errorf("Tx.RerequestAnchorBatch: %w", err)
	}
	return b, nil
}

// MarkAnchored records the confirmed tx once; false when the batch is
// unknown, already anchored, or the root does not match.
func (s *Store) MarkAnchored(ctx context.Context, b entity.AnchorBatch) (bool, error) {
	tag, err := s.pool.Exec(ctx, `UPDATE dispute.anchor_batches SET status = 'ANCHORED', chain_id = $3, tx_hash = $4,
			block_number = $5, anchored_by = $6, anchored_at = $7, last_error = NULL
		WHERE id = $1 AND merkle_root = $2 AND status <> 'ANCHORED'`,
		b.ID, b.MerkleRoot, b.ChainID, b.TxHash, b.BlockNumber, b.AnchoredBy, b.AnchoredAt)
	if err != nil {
		return false, fmt.Errorf("Store.MarkAnchored: %w", err)
	}
	return tag.RowsAffected() == 1, nil
}

// MarkAnchorFailed records why a pending batch was not anchored; false when
// the batch is not ours (escrow's) or no longer pending.
func (s *Store) MarkAnchorFailed(ctx context.Context, id uuid.UUID, reason string) (bool, error) {
	tag, err := s.pool.Exec(ctx, `UPDATE dispute.anchor_batches SET status = 'FAILED', last_error = $2
		WHERE id = $1 AND status = 'PENDING'`, id, reason)
	if err != nil {
		return false, fmt.Errorf("Store.MarkAnchorFailed: %w", err)
	}
	return tag.RowsAffected() == 1, nil
}

// ProofRow is one case event with the batch it was anchored in (nil if not yet).
type ProofRow struct {
	Event     entity.CaseEvent
	Batch     *entity.AnchorBatch
	LeafIndex int
}

// CaseProof returns a case's events in seq order with their batches.
func (s *Store) CaseProof(ctx context.Context, caseID uuid.UUID) ([]ProofRow, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT e.id, e.case_id, e.seq, coalesce(e.from_status,''), e.to_status, e.action, e.actor_role, e.payload_hash,
			e.public_summary, e.event_hash, e.created_at,
			l.leaf_index, b.id, b.merkle_root, b.leaf_count, b.status, b.attempts, b.requested_at, coalesce(b.last_error,''),
			coalesce(b.chain_id,0), coalesce(b.tx_hash,''), coalesce(b.block_number,0), coalesce(b.anchored_by,''), b.anchored_at
		FROM dispute.case_events e
		LEFT JOIN dispute.anchor_leaves l ON l.event_id = e.id
		LEFT JOIN dispute.anchor_batches b ON b.id = l.batch_id
		WHERE e.case_id = $1 ORDER BY e.seq`, caseID)
	if err != nil {
		return nil, fmt.Errorf("Store.CaseProof: %w", err)
	}
	defer rows.Close()
	var out []ProofRow
	for rows.Next() {
		var r ProofRow
		var leaf *int
		var bid *uuid.UUID
		var b entity.AnchorBatch
		var status, lastErr, txHash, by *string
		var root []byte
		var count, attempts *int
		var requested, anchored *time.Time
		var chain, block *int64
		e := &r.Event
		if err := rows.Scan(&e.ID, &e.CaseID, &e.Seq, &e.FromStatus, &e.ToStatus, &e.Action, &e.ActorRole, &e.PayloadHash,
			&e.PublicSummary, &e.EventHash, &e.CreatedAt,
			&leaf, &bid, &root, &count, &status, &attempts, &requested, &lastErr, &chain, &txHash, &block, &by, &anchored); err != nil {
			return nil, fmt.Errorf("Store.CaseProof: %w", err)
		}
		if bid != nil {
			b = entity.AnchorBatch{ID: *bid, MerkleRoot: root, LeafCount: *count, Status: *status, Attempts: *attempts,
				RequestedAt: *requested, LastError: *lastErr, ChainID: *chain, TxHash: *txHash, BlockNumber: *block,
				AnchoredBy: *by, AnchoredAt: anchored}
			r.Batch, r.LeafIndex = &b, *leaf
		}
		out = append(out, r)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("Store.CaseProof: %w", err)
	}
	return out, nil
}

// BatchLeafHashes returns a batch's event hashes in leaf order.
func (s *Store) BatchLeafHashes(ctx context.Context, batchID uuid.UUID) ([][]byte, error) {
	rows, err := s.pool.Query(ctx, `SELECT e.event_hash FROM dispute.anchor_leaves l
		JOIN dispute.case_events e ON e.id = l.event_id WHERE l.batch_id = $1 ORDER BY l.leaf_index`, batchID)
	if err != nil {
		return nil, fmt.Errorf("Store.BatchLeafHashes: %w", err)
	}
	hs, err := pgx.CollectRows(rows, pgx.RowTo[[]byte])
	if err != nil {
		return nil, fmt.Errorf("Store.BatchLeafHashes: %w", err)
	}
	return hs, nil
}
