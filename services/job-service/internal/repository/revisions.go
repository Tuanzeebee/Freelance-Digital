package repository

import (
	"context"
	"errors"
	"fmt"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
)

// maxRevisionList caps one revisions list.
// ponytail: no paging; add a cursor on revision if a job is ever edited this often.
const maxRevisionList = 200

// MaxRevision is the job's latest revision number, 0 before its first edit. Read under the job's row lock.
func (t *Tx) MaxRevision(ctx context.Context, jobID uuid.UUID) (int, error) {
	var n int
	if err := t.tx.QueryRow(ctx, `SELECT coalesce(max(revision), 0) FROM job.job_revisions WHERE job_id = $1`, jobID).Scan(&n); err != nil {
		return 0, fmt.Errorf("Tx.MaxRevision: %w", err)
	}
	return n, nil
}

// InsertRevision appends one revision of a job.
func (t *Tx) InsertRevision(ctx context.Context, r *entity.JobRevision) error {
	_, err := t.tx.Exec(ctx, `INSERT INTO job.job_revisions (job_id, revision, changed, important, created_by, created_at)
		VALUES ($1, $2, $3, $4, $5, $6)`, r.JobID, r.Revision, r.Changed, r.Important, r.CreatedBy, r.CreatedAt)
	if err != nil {
		return fmt.Errorf("Tx.InsertRevision: %w", err)
	}
	return nil
}

// FlagProposalsForReconfirm asks every live proposal of the job that is not rejected to reconfirm against
// revision; one already waiting is moved to this newer revision.
func (t *Tx) FlagProposalsForReconfirm(ctx context.Context, jobID uuid.UUID, revision int) error {
	if _, err := t.tx.Exec(ctx, `UPDATE job.proposals SET reconfirm_revision = $2
		WHERE job_id = $1 AND status = 'submitted' AND client_status <> 'rejected'`, jobID, revision); err != nil {
		return fmt.Errorf("Tx.FlagProposalsForReconfirm: %w", err)
	}
	return nil
}

// ActiveApplicantIDs lists the freelancers with a live proposal on the job that is not rejected, oldest first.
func (t *Tx) ActiveApplicantIDs(ctx context.Context, jobID uuid.UUID) ([]uuid.UUID, error) {
	rows, err := t.tx.Query(ctx, `SELECT freelancer_id FROM job.proposals
		WHERE job_id = $1 AND status = 'submitted' AND client_status <> 'rejected' ORDER BY created_at, id`, jobID)
	if err != nil {
		return nil, fmt.Errorf("Tx.ActiveApplicantIDs: %w", err)
	}
	ids, err := pgx.CollectRows(rows, pgx.RowTo[uuid.UUID])
	if err != nil {
		return nil, fmt.Errorf("Tx.ActiveApplicantIDs: %w", err)
	}
	return ids, nil
}

// Revisions lists a job's revisions, newest first.
func (s *Store) Revisions(ctx context.Context, jobID uuid.UUID) ([]entity.JobRevision, error) {
	rows, err := s.pool.Query(ctx, `SELECT job_id, revision, changed, important, created_by, created_at
		FROM job.job_revisions WHERE job_id = $1 ORDER BY revision DESC LIMIT $2`, jobID, maxRevisionList)
	if err != nil {
		return nil, fmt.Errorf("Store.Revisions: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (entity.JobRevision, error) {
		var x entity.JobRevision
		err := r.Scan(&x.JobID, &x.Revision, &x.Changed, &x.Important, &x.CreatedBy, &x.CreatedAt)
		return x, err
	})
	if err != nil {
		return nil, fmt.Errorf("Store.Revisions: %w", err)
	}
	return out, nil
}

// ProposalJobID reads the job of a proposal without locking anything, so a caller can lock the job first.
func (t *Tx) ProposalJobID(ctx context.Context, id uuid.UUID) (uuid.UUID, error) {
	var jobID uuid.UUID
	err := t.tx.QueryRow(ctx, `SELECT job_id FROM job.proposals WHERE id = $1`, id).Scan(&jobID)
	if errors.Is(err, pgx.ErrNoRows) {
		return uuid.Nil, fmt.Errorf("Tx.ProposalJobID: %w", ErrNotFound)
	}
	if err != nil {
		return uuid.Nil, fmt.Errorf("Tx.ProposalJobID: %w", err)
	}
	return jobID, nil
}

// SaveReconfirm writes a reconfirmed proposal: its price and days, nothing pending, and when.
func (t *Tx) SaveReconfirm(ctx context.Context, p *entity.Proposal) error {
	tag, err := t.tx.Exec(ctx, `UPDATE job.proposals SET price_vnd = $2, days = $3, reconfirm_revision = NULL,
		reconfirmed_at = $4, updated_at = $4 WHERE id = $1`, p.ID, p.PriceVND, p.Days, p.ReconfirmedAt)
	if err != nil {
		return fmt.Errorf("Tx.SaveReconfirm: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return fmt.Errorf("Tx.SaveReconfirm: %w", ErrNotFound)
	}
	return nil
}
