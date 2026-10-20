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

const invitationCols = `i.id, i.job_id, i.freelancer_id, i.invited_by, i.message, i.status, i.created_at, i.updated_at`

func scanInvitation(row pgx.Row) (entity.Invitation, error) {
	var i entity.Invitation
	err := row.Scan(&i.ID, &i.JobID, &i.FreelancerID, &i.InvitedBy, &i.Message, &i.Status, &i.CreatedAt, &i.UpdatedAt)
	return i, err
}

// InvitationCounts counts the job's invitations created at or after since, and all of them.
func (t *Tx) InvitationCounts(ctx context.Context, jobID uuid.UUID, since time.Time) (recent, total int, err error) {
	err = t.tx.QueryRow(ctx, `SELECT count(*) FILTER (WHERE created_at >= $2), count(*) FROM job.invitations WHERE job_id = $1`,
		jobID, since).Scan(&recent, &total)
	if err != nil {
		return 0, 0, fmt.Errorf("Tx.InvitationCounts: %w", err)
	}
	return recent, total, nil
}

// InvitedAmong reports which of ids already have an invitation to the job, in any status.
func (t *Tx) InvitedAmong(ctx context.Context, jobID uuid.UUID, ids []uuid.UUID) (map[uuid.UUID]bool, error) {
	rows, err := t.tx.Query(ctx, `SELECT freelancer_id FROM job.invitations WHERE job_id = $1 AND freelancer_id = ANY($2)`, jobID, ids)
	if err != nil {
		return nil, fmt.Errorf("Tx.InvitedAmong: %w", err)
	}
	found, err := pgx.CollectRows(rows, pgx.RowTo[uuid.UUID])
	if err != nil {
		return nil, fmt.Errorf("Tx.InvitedAmong: %w", err)
	}
	out := make(map[uuid.UUID]bool, len(found))
	for _, id := range found {
		out[id] = true
	}
	return out, nil
}

// InsertInvitation stores a new invitation.
func (t *Tx) InsertInvitation(ctx context.Context, i *entity.Invitation) error {
	_, err := t.tx.Exec(ctx, `INSERT INTO job.invitations (id, job_id, freelancer_id, invited_by, message, status, created_at, updated_at)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`, i.ID, i.JobID, i.FreelancerID, i.InvitedBy, i.Message, i.Status, i.CreatedAt, i.UpdatedAt)
	if err != nil {
		return fmt.Errorf("Tx.InsertInvitation: %w", err)
	}
	return nil
}

// LockInvitation reads one invitation FOR UPDATE.
func (t *Tx) LockInvitation(ctx context.Context, id uuid.UUID) (*entity.Invitation, error) {
	i, err := scanInvitation(t.tx.QueryRow(ctx, `SELECT `+invitationCols+` FROM job.invitations i WHERE i.id = $1 FOR UPDATE`, id))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, fmt.Errorf("Tx.LockInvitation: %w", ErrNotFound)
	}
	if err != nil {
		return nil, fmt.Errorf("Tx.LockInvitation: %w", err)
	}
	return &i, nil
}

// SetInvitationStatus writes the status of one invitation.
func (t *Tx) SetInvitationStatus(ctx context.Context, id uuid.UUID, status string, at time.Time) error {
	if _, err := t.tx.Exec(ctx, `UPDATE job.invitations SET status = $2, updated_at = $3 WHERE id = $1`, id, status, at); err != nil {
		return fmt.Errorf("Tx.SetInvitationStatus: %w", err)
	}
	return nil
}

// MarkInvitationApplied moves the freelancer's invitation to the job, if any, to applied (a declined one included).
func (t *Tx) MarkInvitationApplied(ctx context.Context, jobID, freelancerID uuid.UUID, at time.Time) error {
	if _, err := t.tx.Exec(ctx, `UPDATE job.invitations SET status = 'applied', updated_at = $3
		WHERE job_id = $1 AND freelancer_id = $2 AND status <> 'applied'`, jobID, freelancerID, at); err != nil {
		return fmt.Errorf("Tx.MarkInvitationApplied: %w", err)
	}
	return nil
}

// MarkInvitationViewed moves a still-unopened invitation of the freelancer to the job to viewed.
func (s *Store) MarkInvitationViewed(ctx context.Context, jobID, freelancerID uuid.UUID, at time.Time) error {
	if _, err := s.pool.Exec(ctx, `UPDATE job.invitations SET status = 'viewed', updated_at = $3
		WHERE job_id = $1 AND freelancer_id = $2 AND status = 'invited'`, jobID, freelancerID, at); err != nil {
		return fmt.Errorf("Store.MarkInvitationViewed: %w", err)
	}
	return nil
}

// JobInvitations lists a job's invitations, newest first (at most 50 exist, the per-job cap).
func (s *Store) JobInvitations(ctx context.Context, jobID uuid.UUID) ([]entity.Invitation, error) {
	rows, err := s.pool.Query(ctx, `SELECT `+invitationCols+` FROM job.invitations i
		WHERE i.job_id = $1 ORDER BY i.created_at DESC, i.id DESC`, jobID)
	if err != nil {
		return nil, fmt.Errorf("Store.JobInvitations: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (entity.Invitation, error) { return scanInvitation(r) })
	if err != nil {
		return nil, fmt.Errorf("Store.JobInvitations: %w", err)
	}
	return out, nil
}

// InvitationWithJob is an invitation with the title and status of its job.
type InvitationWithJob struct {
	Invitation entity.Invitation
	JobTitle   string
	JobStatus  string
}

// InvitationsOf lists a freelancer's latest invitations, newest first, hiding soft-deleted jobs.
func (s *Store) InvitationsOf(ctx context.Context, freelancerID uuid.UUID, limit int) ([]InvitationWithJob, error) {
	rows, err := s.pool.Query(ctx, `SELECT `+invitationCols+`, j.title, j.status
		FROM job.invitations i JOIN job.jobs j ON j.id = i.job_id
		WHERE i.freelancer_id = $1 AND j.deleted_at IS NULL ORDER BY i.created_at DESC, i.id DESC LIMIT $2`, freelancerID, limit)
	if err != nil {
		return nil, fmt.Errorf("Store.InvitationsOf: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (InvitationWithJob, error) {
		var x InvitationWithJob
		i := &x.Invitation
		err := r.Scan(&i.ID, &i.JobID, &i.FreelancerID, &i.InvitedBy, &i.Message, &i.Status, &i.CreatedAt, &i.UpdatedAt, &x.JobTitle, &x.JobStatus)
		return x, err
	})
	if err != nil {
		return nil, fmt.Errorf("Store.InvitationsOf: %w", err)
	}
	return out, nil
}
