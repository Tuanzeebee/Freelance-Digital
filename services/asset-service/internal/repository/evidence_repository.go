package repository

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/evidence"
)

// EvidenceRepository holds the PE-1 evidence tables (migration 0018). SQL is written by hand,
// like DraftRepository, so the AssetRepository fakes stay as they are.
type EvidenceRepository interface {
	// SaveFiles replaces the asset's file list in one transaction.
	SaveFiles(ctx context.Context, assetID uuid.UUID, files []evidence.FileEntry) error
	// Append adds the next receipt of the asset's chain under a per-asset lock. build gets the
	// previous event hash (nil for the first) and the next seq. When a receipt with the same
	// (level, content hash, dedupe) exists, it is returned with created=false and build is not called.
	Append(ctx context.Context, assetID uuid.UUID, key ReceiptKey, build func(prev []byte, seq int) (entity.Receipt, error)) (r entity.Receipt, created bool, err error)
	// List returns the asset's receipts in chain order.
	List(ctx context.Context, assetID uuid.UUID) ([]entity.Receipt, error)
	// CatalogueMatches compares the asset's files (size >= minSize) with other sellers' live assets.
	CatalogueMatches(ctx context.Context, assetID, ownerID uuid.UUID, minSize int64, commonOwners int) (entity.CatalogueStats, error)
	// MissingEvidence lists sealed, live assets without an L1 receipt for their current content hash
	// and on-chain id (a registration after the first receipt needs a new L1 that names it).
	MissingEvidence(ctx context.Context, limit int) ([]uuid.UUID, error)

	// CreateAnchorBatch batches up to limit unanchored receipts (creation order) under
	// root(event hashes), stores it and queues msg(batch) in the same transaction, one batcher at
	// a time. false when nothing was unanchored.
	CreateAnchorBatch(ctx context.Context, limit int, now time.Time, root func([][]byte) []byte, msg func(entity.AnchorBatch) OutboxEvent) (bool, error)
	// StaleAnchorBatches lists batches not anchored and last requested before the cutoff.
	StaleAnchorBatches(ctx context.Context, before time.Time, limit int) ([]uuid.UUID, error)
	// RerequestAnchorBatch marks a batch requested again and queues msg; ErrNotFound when anchored meanwhile.
	RerequestAnchorBatch(ctx context.Context, id uuid.UUID, now time.Time, msg func(entity.AnchorBatch) OutboxEvent) error
	// MarkAnchored records the anchor tx; false for another service's batch, a wrong root or a duplicate.
	MarkAnchored(ctx context.Context, b entity.AnchorBatch) (bool, error)
	// MarkAnchorFailed records why a pending batch was not anchored; false when not ours or not pending.
	MarkAnchorFailed(ctx context.Context, id uuid.UUID, reason string) (bool, error)
	// ReceiptAnchors returns, per receipt of the asset that is in a batch, the batch and its leaves.
	ReceiptAnchors(ctx context.Context, assetID uuid.UUID) (map[uuid.UUID]*entity.ReceiptAnchor, error)
}

// ReceiptKey identifies a receipt for idempotency: one per (level, content hash, dedupe).
type ReceiptKey struct{ Level, ContentHash, Dedupe string }

type pgEvidenceRepository struct{ pool *pgxpool.Pool }

// NewEvidenceRepository returns the Postgres EvidenceRepository.
func NewEvidenceRepository(pool *pgxpool.Pool) EvidenceRepository {
	return &pgEvidenceRepository{pool: pool}
}

func (r *pgEvidenceRepository) SaveFiles(ctx context.Context, assetID uuid.UUID, files []evidence.FileEntry) error {
	err := pgx.BeginFunc(ctx, r.pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `DELETE FROM asset_files WHERE asset_id = $1`, assetID); err != nil {
			return err
		}
		rows := make([][]any, len(files))
		for i, f := range files {
			rows[i] = []any{assetID, f.Path, f.Size, f.SHA256[:]}
		}
		_, err := tx.CopyFrom(ctx, pgx.Identifier{"asset_files"}, []string{"asset_id", "path", "size_bytes", "sha256"}, pgx.CopyFromRows(rows))
		return err
	})
	if err != nil {
		return fmt.Errorf("pgEvidenceRepository.SaveFiles: %w", err)
	}
	return nil
}

const receiptCols = `id, asset_id, seq, level, content_hash, file_root, dedupe, kid, jws, prev_hash, event_hash, created_at`

func scanReceipt(row pgx.Row) (entity.Receipt, error) {
	var rc entity.Receipt
	err := row.Scan(&rc.ID, &rc.AssetID, &rc.Seq, &rc.Level, &rc.ContentHash, &rc.FileRoot, &rc.Dedupe, &rc.Kid,
		&rc.JWS, &rc.PrevHash, &rc.EventHash, &rc.CreatedAt)
	return rc, err
}

func (r *pgEvidenceRepository) Append(ctx context.Context, assetID uuid.UUID, key ReceiptKey,
	build func(prev []byte, seq int) (entity.Receipt, error)) (entity.Receipt, bool, error) {
	var out entity.Receipt
	created := false
	err := pgx.BeginFunc(ctx, r.pool, func(tx pgx.Tx) error {
		// One writer per asset chain; other assets are not blocked.
		if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended('evidence:' || $1::text, 0))`, assetID); err != nil {
			return err
		}
		existing, err := scanReceipt(tx.QueryRow(ctx, `SELECT `+receiptCols+` FROM evidence_receipts
			WHERE asset_id = $1 AND level = $2 AND content_hash = $3 AND dedupe = $4`, assetID, key.Level, key.ContentHash, key.Dedupe))
		if err == nil {
			out = existing
			return nil
		}
		if !errors.Is(err, pgx.ErrNoRows) {
			return err
		}
		var prev []byte
		seq := 1
		err = tx.QueryRow(ctx, `SELECT seq, event_hash FROM evidence_receipts WHERE asset_id = $1 ORDER BY seq DESC LIMIT 1`,
			assetID).Scan(&seq, &prev)
		switch {
		case errors.Is(err, pgx.ErrNoRows):
			prev, seq = nil, 1
		case err != nil:
			return err
		default:
			seq++
		}
		rc, err := build(prev, seq)
		if err != nil {
			return err
		}
		if rc.AssetID != assetID || rc.Seq != seq || rc.Level != key.Level || rc.ContentHash != key.ContentHash || rc.Dedupe != key.Dedupe {
			return fmt.Errorf("receipt does not match its key or chain position")
		}
		if _, err := tx.Exec(ctx, `INSERT INTO evidence_receipts (`+receiptCols+`)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`, rc.ID, rc.AssetID, rc.Seq, rc.Level, rc.ContentHash,
			rc.FileRoot, rc.Dedupe, rc.Kid, rc.JWS, rc.PrevHash, rc.EventHash, rc.CreatedAt); err != nil {
			return err
		}
		out, created = rc, true
		return nil
	})
	if err != nil {
		return entity.Receipt{}, false, fmt.Errorf("pgEvidenceRepository.Append: %w", err)
	}
	return out, created, nil
}

func (r *pgEvidenceRepository) List(ctx context.Context, assetID uuid.UUID) ([]entity.Receipt, error) {
	rows, err := r.pool.Query(ctx, `SELECT `+receiptCols+` FROM evidence_receipts WHERE asset_id = $1 ORDER BY seq`, assetID)
	if err != nil {
		return nil, fmt.Errorf("pgEvidenceRepository.List: %w", err)
	}
	defer rows.Close()
	var out []entity.Receipt
	for rows.Next() {
		rc, err := scanReceipt(rows)
		if err != nil {
			return nil, fmt.Errorf("pgEvidenceRepository.List: %w", err)
		}
		out = append(out, rc)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("pgEvidenceRepository.List: %w", err)
	}
	return out, nil
}

// catalogueSQL: owners are counted over every live asset holding the hash (this one included);
// a hash held by commonOwners or more owners is boilerplate, ignored and counted.
const catalogueSQL = `
WITH mine AS (
  SELECT sha256, size_bytes FROM asset_files WHERE asset_id = $1 AND size_bytes >= $3
), holders AS (
  SELECT f.sha256, a.id AS asset_id, a.owner_id
  FROM asset_files f JOIN assets a ON a.id = f.asset_id
  WHERE a.deleted_at IS NULL AND f.sha256 IN (SELECT sha256 FROM mine)
), owners AS (
  SELECT sha256, count(DISTINCT owner_id) AS n FROM holders GROUP BY sha256
), foreign_hits AS (
  SELECT DISTINCT sha256, asset_id FROM holders WHERE owner_id <> $2 AND asset_id <> $1
)
SELECT
  (SELECT count(*) FROM mine),
  (SELECT count(*) FROM mine m JOIN owners o USING (sha256)
     WHERE o.n < $4 AND EXISTS (SELECT 1 FROM foreign_hits h WHERE h.sha256 = m.sha256)),
  (SELECT coalesce(sum(m.size_bytes), 0) FROM mine m JOIN owners o USING (sha256)
     WHERE o.n < $4 AND EXISTS (SELECT 1 FROM foreign_hits h WHERE h.sha256 = m.sha256)),
  (SELECT count(*) FROM mine m JOIN owners o USING (sha256) WHERE o.n >= $4),
  (SELECT count(DISTINCT f.asset_id) FROM asset_files f JOIN assets a ON a.id = f.asset_id
     WHERE a.deleted_at IS NULL AND a.owner_id <> $2),
  coalesce((SELECT array_agg(DISTINCT h.asset_id) FROM foreign_hits h JOIN owners o USING (sha256) WHERE o.n < $4), '{}')`

func (r *pgEvidenceRepository) CatalogueMatches(ctx context.Context, assetID, ownerID uuid.UUID, minSize int64, commonOwners int) (entity.CatalogueStats, error) {
	var s entity.CatalogueStats
	err := r.pool.QueryRow(ctx, catalogueSQL, assetID, ownerID, minSize, commonOwners).Scan(
		&s.FilesChecked, &s.MatchedFiles, &s.MatchedBytes, &s.CommonIgnored, &s.AssetsCompared, &s.MatchedAssets)
	if err != nil {
		return entity.CatalogueStats{}, fmt.Errorf("pgEvidenceRepository.CatalogueMatches: %w", err)
	}
	return s, nil
}

func (r *pgEvidenceRepository) MissingEvidence(ctx context.Context, limit int) ([]uuid.UUID, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT a.id FROM assets a
		WHERE a.deleted_at IS NULL AND a.original_key IS NOT NULL AND a.content_hash IS NOT NULL
		  AND NOT EXISTS (SELECT 1 FROM evidence_receipts e
		                  WHERE e.asset_id = a.id AND e.level = 'L1_INTEGRITY' AND e.content_hash = a.content_hash
		                    AND e.dedupe = coalesce(a.onchain_asset_id, ''))
		ORDER BY a.created_at, a.id LIMIT $1`, limit)
	if err != nil {
		return nil, fmt.Errorf("pgEvidenceRepository.MissingEvidence: %w", err)
	}
	ids, err := pgx.CollectRows(rows, pgx.RowTo[uuid.UUID])
	if err != nil {
		return nil, fmt.Errorf("pgEvidenceRepository.MissingEvidence: %w", err)
	}
	return ids, nil
}
