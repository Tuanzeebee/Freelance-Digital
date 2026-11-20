package repository

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
)

const matchesCols = `job_id, input_hash, COALESCE(result_hash, ''), status, COALESCE(retrieval_method, ''),
	matches, COALESCE(error, ''), requested_at, matched_at`

func scanMatches(row pgx.Row) (*entity.JobMatches, error) {
	var m entity.JobMatches
	err := row.Scan(&m.JobID, &m.InputHash, &m.ResultHash, &m.Status, &m.RetrievalMethod, &m.Matches,
		&m.Error, &m.RequestedAt, &m.MatchedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &m, nil
}

// JobMatches reads the stored matching result of a job; nil when it has none.
func (t *Tx) JobMatches(ctx context.Context, jobID uuid.UUID) (*entity.JobMatches, error) {
	m, err := scanMatches(t.tx.QueryRow(ctx, `SELECT `+matchesCols+` FROM job.job_matches WHERE job_id = $1`, jobID))
	if err != nil {
		return nil, fmt.Errorf("Tx.JobMatches: %w", err)
	}
	return m, nil
}

// JobMatches reads the stored matching result of a job outside a transaction; nil when it has none.
func (s *Store) JobMatches(ctx context.Context, jobID uuid.UUID) (*entity.JobMatches, error) {
	m, err := scanMatches(s.pool.QueryRow(ctx, `SELECT `+matchesCols+` FROM job.job_matches WHERE job_id = $1`, jobID))
	if err != nil {
		return nil, fmt.Errorf("Store.JobMatches: %w", err)
	}
	return m, nil
}

// RequestMatches marks a new run for inputHash pending. The previous matches and result_hash stay,
// so the page can show the old list while the new run is computed.
func (t *Tx) RequestMatches(ctx context.Context, jobID uuid.UUID, inputHash string, at time.Time) error {
	if _, err := t.tx.Exec(ctx, `INSERT INTO job.job_matches (job_id, input_hash, status, requested_at)
		VALUES ($1, $2, 'pending', $3) ON CONFLICT (job_id) DO UPDATE SET input_hash = EXCLUDED.input_hash,
		status = 'pending', requested_at = EXCLUDED.requested_at, error = NULL`, jobID, inputHash, at); err != nil {
		return fmt.Errorf("Tx.RequestMatches: %w", err)
	}
	return nil
}

// StoreMatches applies a ranker answer for inputHash and reports whether it was the current run.
// An answer for an older input changes nothing. errMsg != "" marks the run failed and keeps the
// previous matches.
func (t *Tx) StoreMatches(ctx context.Context, jobID uuid.UUID, inputHash, method string,
	matches json.RawMessage, errMsg string, at time.Time) (bool, error) {
	var (
		q    string
		args []any
	)
	if errMsg != "" {
		q = `UPDATE job.job_matches SET status = 'failed', error = $3 WHERE job_id = $1 AND input_hash = $2`
		args = []any{jobID, inputHash, errMsg}
	} else {
		q = `UPDATE job.job_matches SET status = 'ready', result_hash = input_hash, matches = $3,
			retrieval_method = NULLIF($4, ''), matched_at = $5, error = NULL WHERE job_id = $1 AND input_hash = $2`
		args = []any{jobID, inputHash, matches, method, at}
	}
	tag, err := t.tx.Exec(ctx, q, args...)
	if err != nil {
		return false, fmt.Errorf("Tx.StoreMatches: %w", err)
	}
	return tag.RowsAffected() == 1, nil
}
