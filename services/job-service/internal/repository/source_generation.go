package repository

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

// ErrSourceGenerationUsed: another job already came from this AI generation (ADR-060).
var ErrSourceGenerationUsed = errors.New("generation already has a draft")

// SourceJob is the job made from one AI generation; DeletedAt set when it was soft-deleted.
type SourceJob struct {
	ID        uuid.UUID
	ClientID  uuid.UUID
	Status    string
	DeletedAt *time.Time
}

// JobBySourceGeneration finds the job made from gen, deleted or not; ErrNotFound when none.
func (t *Tx) JobBySourceGeneration(ctx context.Context, gen uuid.UUID) (*SourceJob, error) {
	var j SourceJob
	err := t.tx.QueryRow(ctx, `SELECT id, client_id, status, deleted_at FROM job.jobs WHERE source_generation_id = $1`, gen).
		Scan(&j.ID, &j.ClientID, &j.Status, &j.DeletedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("Tx.JobBySourceGeneration: %w", err)
	}
	return &j, nil
}

// SetSourceGeneration records the generation a new job came from.
func (t *Tx) SetSourceGeneration(ctx context.Context, jobID, gen uuid.UUID) error {
	_, err := t.tx.Exec(ctx, `UPDATE job.jobs SET source_generation_id = $2 WHERE id = $1`, jobID, gen)
	var pg *pgconn.PgError
	if errors.As(err, &pg) && pg.Code == "23505" {
		return ErrSourceGenerationUsed
	}
	if err != nil {
		return fmt.Errorf("Tx.SetSourceGeneration: %w", err)
	}
	return nil
}
