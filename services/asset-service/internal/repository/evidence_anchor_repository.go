package repository

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/repository/sqlcdb"
)

// Anchoring of evidence receipts, the same flow as job-service's chain batches (migration 0018).

const batchCols = `b.id, b.merkle_root, b.leaf_count, b.status, b.requested_at, coalesce(b.chain_id, 0),
	coalesce(b.tx_hash, ''), coalesce(b.block_number, 0), coalesce(b.anchored_by, ''), b.anchored_at`

func batchDest(b *entity.AnchorBatch) []any {
	return []any{&b.ID, &b.MerkleRoot, &b.LeafCount, &b.Status, &b.RequestedAt, &b.ChainID, &b.TxHash,
		&b.BlockNumber, &b.AnchoredBy, &b.AnchoredAt}
}

func (r *pgEvidenceRepository) CreateAnchorBatch(ctx context.Context, limit int, now time.Time,
	root func([][]byte) []byte, msg func(entity.AnchorBatch) OutboxEvent) (bool, error) {
	created := false
	err := pgx.BeginFunc(ctx, r.pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended('evidence-anchoring', 0))`); err != nil {
			return err
		}
		rows, err := tx.Query(ctx, `SELECT e.id, e.event_hash FROM evidence_receipts e
			WHERE NOT EXISTS (SELECT 1 FROM evidence_anchor_leaves l WHERE l.receipt_id = e.id)
			ORDER BY e.created_at, e.id LIMIT $1`, limit)
		if err != nil {
			return err
		}
		var ids []uuid.UUID
		var hashes [][]byte
		for rows.Next() {
			var id uuid.UUID
			var h []byte
			if err := rows.Scan(&id, &h); err != nil {
				rows.Close()
				return err
			}
			ids, hashes = append(ids, id), append(hashes, h)
		}
		rows.Close()
		if err := rows.Err(); err != nil || len(ids) == 0 {
			return err
		}
		b := entity.AnchorBatch{ID: uuid.New(), MerkleRoot: root(hashes), LeafCount: len(ids), Status: "PENDING", RequestedAt: now}
		if _, err := tx.Exec(ctx, `INSERT INTO evidence_anchor_batches (id, merkle_root, leaf_count, requested_at, created_at)
			VALUES ($1, $2, $3, $4, $4)`, b.ID, b.MerkleRoot, b.LeafCount, b.RequestedAt); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO evidence_anchor_leaves (receipt_id, batch_id, leaf_index)
			SELECT e, $1, i - 1 FROM unnest($2::uuid[]) WITH ORDINALITY AS t(e, i)`, b.ID, ids); err != nil {
			return err
		}
		created = true
		return insertEvents(ctx, sqlcdb.New(tx), []OutboxEvent{msg(b)})
	})
	if err != nil {
		return false, fmt.Errorf("pgEvidenceRepository.CreateAnchorBatch: %w", err)
	}
	return created, nil
}

func (r *pgEvidenceRepository) StaleAnchorBatches(ctx context.Context, before time.Time, limit int) ([]uuid.UUID, error) {
	rows, err := r.pool.Query(ctx, `SELECT id FROM evidence_anchor_batches
		WHERE status <> 'ANCHORED' AND requested_at < $1 ORDER BY requested_at LIMIT $2`, before, limit)
	if err != nil {
		return nil, fmt.Errorf("pgEvidenceRepository.StaleAnchorBatches: %w", err)
	}
	ids, err := pgx.CollectRows(rows, pgx.RowTo[uuid.UUID])
	if err != nil {
		return nil, fmt.Errorf("pgEvidenceRepository.StaleAnchorBatches: %w", err)
	}
	return ids, nil
}

func (r *pgEvidenceRepository) RerequestAnchorBatch(ctx context.Context, id uuid.UUID, now time.Time, msg func(entity.AnchorBatch) OutboxEvent) error {
	err := pgx.BeginFunc(ctx, r.pool, func(tx pgx.Tx) error {
		var b entity.AnchorBatch
		err := tx.QueryRow(ctx, `UPDATE evidence_anchor_batches b SET status = 'PENDING', attempts = attempts + 1,
			requested_at = $2 WHERE b.id = $1 AND b.status <> 'ANCHORED' RETURNING `+batchCols, id, now).Scan(batchDest(&b)...)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		}
		if err != nil {
			return err
		}
		return insertEvents(ctx, sqlcdb.New(tx), []OutboxEvent{msg(b)})
	})
	if err != nil {
		return fmt.Errorf("pgEvidenceRepository.RerequestAnchorBatch: %w", err)
	}
	return nil
}

func (r *pgEvidenceRepository) MarkAnchored(ctx context.Context, b entity.AnchorBatch) (bool, error) {
	tag, err := r.pool.Exec(ctx, `UPDATE evidence_anchor_batches SET status = 'ANCHORED', chain_id = $3, tx_hash = $4,
			block_number = $5, anchored_by = $6, anchored_at = $7, last_error = NULL
		WHERE id = $1 AND merkle_root = $2 AND status <> 'ANCHORED'`,
		b.ID, b.MerkleRoot, b.ChainID, b.TxHash, b.BlockNumber, b.AnchoredBy, b.AnchoredAt)
	if err != nil {
		return false, fmt.Errorf("pgEvidenceRepository.MarkAnchored: %w", err)
	}
	return tag.RowsAffected() == 1, nil
}

func (r *pgEvidenceRepository) MarkAnchorFailed(ctx context.Context, id uuid.UUID, reason string) (bool, error) {
	tag, err := r.pool.Exec(ctx, `UPDATE evidence_anchor_batches SET status = 'FAILED', last_error = $2
		WHERE id = $1 AND status = 'PENDING'`, id, reason)
	if err != nil {
		return false, fmt.Errorf("pgEvidenceRepository.MarkAnchorFailed: %w", err)
	}
	return tag.RowsAffected() == 1, nil
}

func (r *pgEvidenceRepository) ReceiptAnchors(ctx context.Context, assetID uuid.UUID) (map[uuid.UUID]*entity.ReceiptAnchor, error) {
	rows, err := r.pool.Query(ctx, `SELECT l.receipt_id, l.leaf_index, `+batchCols+`,
			(SELECT array_agg(e2.event_hash ORDER BY l2.leaf_index) FROM evidence_anchor_leaves l2
			   JOIN evidence_receipts e2 ON e2.id = l2.receipt_id WHERE l2.batch_id = b.id)
		FROM evidence_receipts e
		JOIN evidence_anchor_leaves l ON l.receipt_id = e.id
		JOIN evidence_anchor_batches b ON b.id = l.batch_id
		WHERE e.asset_id = $1`, assetID)
	if err != nil {
		return nil, fmt.Errorf("pgEvidenceRepository.ReceiptAnchors: %w", err)
	}
	defer rows.Close()
	out := map[uuid.UUID]*entity.ReceiptAnchor{}
	for rows.Next() {
		var id uuid.UUID
		a := &entity.ReceiptAnchor{}
		dest := append([]any{&id, &a.LeafIndex}, batchDest(&a.Batch)...)
		if err := rows.Scan(append(dest, &a.Leaves)...); err != nil {
			return nil, fmt.Errorf("pgEvidenceRepository.ReceiptAnchors: %w", err)
		}
		out[id] = a
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("pgEvidenceRepository.ReceiptAnchors: %w", err)
	}
	return out, nil
}
