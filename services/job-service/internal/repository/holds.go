package repository

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
)

// Retention holds (ADR-062 G1-G4, migration 0025).

const holdColumns = `id, contract_id, source, coalesce(source_ref,''), reason_code, reason_text, placed_by, placed_at,
	released_at, released_by, coalesce(release_reason,'')`

func scanHold(r pgx.Row) (*entity.RetentionHold, error) {
	var h entity.RetentionHold
	err := r.Scan(&h.ID, &h.ContractID, &h.Source, &h.SourceRef, &h.ReasonCode, &h.ReasonText, &h.PlacedBy, &h.PlacedAt,
		&h.ReleasedAt, &h.ReleasedBy, &h.ReleaseReason)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	return &h, err
}

// LockDeliveredFiles locks every delivered file of a contract, so a hold placed now waits for a retention
// round that already locked one of them and makes any later round skip them (SKIP LOCKED) until it commits.
func (t *Tx) LockDeliveredFiles(ctx context.Context, contractID uuid.UUID) error {
	if _, err := t.tx.Exec(ctx, `SELECT id FROM job.attachments WHERE contract_id = $1 AND delivery_id IS NOT NULL
		ORDER BY id FOR UPDATE`, contractID); err != nil {
		return fmt.Errorf("Tx.LockDeliveredFiles: %w", err)
	}
	return nil
}

// InsertHold appends a hold.
func (t *Tx) InsertHold(ctx context.Context, h *entity.RetentionHold) error {
	var ref *string
	if h.SourceRef != "" {
		ref = &h.SourceRef
	}
	if _, err := t.tx.Exec(ctx, `INSERT INTO job.retention_holds (id, contract_id, source, source_ref, reason_code, reason_text,
		placed_by, placed_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
		h.ID, h.ContractID, h.Source, ref, h.ReasonCode, h.ReasonText, h.PlacedBy, h.PlacedAt); err != nil {
		return fmt.Errorf("Tx.InsertHold: %w", err)
	}
	return nil
}

// HoldByID locks one hold for a release.
func (t *Tx) HoldByID(ctx context.Context, id uuid.UUID) (*entity.RetentionHold, error) {
	h, err := scanHold(t.tx.QueryRow(ctx, `SELECT `+holdColumns+` FROM job.retention_holds WHERE id = $1 FOR UPDATE`, id))
	if err != nil {
		return nil, fmt.Errorf("Tx.HoldByID: %w", err)
	}
	return h, nil
}

// ReleaseHold records the one release of a hold.
func (t *Tx) ReleaseHold(ctx context.Context, id, by uuid.UUID, reason string, at time.Time) error {
	if _, err := t.tx.Exec(ctx, `UPDATE job.retention_holds SET released_at = $2, released_by = $3, release_reason = $4
		WHERE id = $1`, id, at, by, reason); err != nil {
		return fmt.Errorf("Tx.ReleaseHold: %w", err)
	}
	return nil
}

// HoldsForContract lists a contract's holds, newest first.
func (s *Store) HoldsForContract(ctx context.Context, contractID uuid.UUID) ([]entity.RetentionHold, error) {
	rows, err := s.pool.Query(ctx, `SELECT `+holdColumns+` FROM job.retention_holds WHERE contract_id = $1
		ORDER BY placed_at DESC, id`, contractID)
	if err != nil {
		return nil, fmt.Errorf("Store.HoldsForContract: %w", err)
	}
	hs, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (entity.RetentionHold, error) {
		h, err := scanHold(r)
		if err != nil {
			return entity.RetentionHold{}, err
		}
		return *h, nil
	})
	if err != nil {
		return nil, fmt.Errorf("Store.HoldsForContract: %w", err)
	}
	return hs, nil
}
