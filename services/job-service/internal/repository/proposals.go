package repository

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
)

// ErrActiveProposal is returned by InsertProposal when the freelancer already has a
// submitted proposal on the job (violation of the partial unique index uq_proposals_active).
var ErrActiveProposal = errors.New("active proposal exists")

// maxProposalList caps one proposal list.
// ponytail: no paging; add a keyset cursor like the job lists when a job or a freelancer passes this.
const maxProposalList = 200

// proposalCols is qualified with the alias p, because ProposalsOf joins job.jobs (id and status clash).
const proposalCols = `p.id, p.job_id, p.freelancer_id, p.price_vnd, p.days, p.cover_letter, p.flags, p.status,
	p.client_status, p.client_status_at, p.reconfirm_revision, p.reconfirmed_at, p.created_at, p.updated_at, p.withdrawn_at`

func scanProposal(row pgx.Row) (entity.Proposal, error) {
	var p entity.Proposal
	err := row.Scan(&p.ID, &p.JobID, &p.FreelancerID, &p.PriceVND, &p.Days, &p.CoverLetter, &p.Flags, &p.Status,
		&p.ClientStatus, &p.ClientStatusAt, &p.ReconfirmRevision, &p.ReconfirmedAt, &p.CreatedAt, &p.UpdatedAt, &p.WithdrawnAt)
	return p, err
}

// InsertProposal stores a new proposal. A second live proposal of the same
// freelancer on the job fails with ErrActiveProposal.
func (t *Tx) InsertProposal(ctx context.Context, p *entity.Proposal) error {
	_, err := t.tx.Exec(ctx, `
		INSERT INTO job.proposals (id, job_id, freelancer_id, price_vnd, days, cover_letter, flags, status,
			client_status, created_at, updated_at, withdrawn_at)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
		p.ID, p.JobID, p.FreelancerID, p.PriceVND, p.Days, p.CoverLetter, orEmpty(p.Flags), p.Status,
		p.ClientStatus, p.CreatedAt, p.UpdatedAt, p.WithdrawnAt)
	var pg *pgconn.PgError
	if errors.As(err, &pg) && pg.Code == "23505" && pg.ConstraintName == "uq_proposals_active" {
		return fmt.Errorf("Tx.InsertProposal: %w", ErrActiveProposal)
	}
	if err != nil {
		return fmt.Errorf("Tx.InsertProposal: %w", err)
	}
	return nil
}

// LockProposal reads one proposal FOR UPDATE.
func (t *Tx) LockProposal(ctx context.Context, id uuid.UUID) (*entity.Proposal, error) {
	p, err := scanProposal(t.tx.QueryRow(ctx, `SELECT `+proposalCols+` FROM job.proposals p WHERE p.id = $1 FOR UPDATE`, id))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, fmt.Errorf("Tx.LockProposal: %w", ErrNotFound)
	}
	if err != nil {
		return nil, fmt.Errorf("Tx.LockProposal: %w", err)
	}
	return &p, nil
}

// SaveProposal writes the withdrawal state of a proposal.
func (t *Tx) SaveProposal(ctx context.Context, p *entity.Proposal) error {
	tag, err := t.tx.Exec(ctx, `UPDATE job.proposals SET status = $2, updated_at = $3, withdrawn_at = $4 WHERE id = $1`,
		p.ID, p.Status, p.UpdatedAt, p.WithdrawnAt)
	if err != nil {
		return fmt.Errorf("Tx.SaveProposal: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return fmt.Errorf("Tx.SaveProposal: %w", ErrNotFound)
	}
	return nil
}

// SetProposalClientStatus writes the owner's triage of a proposal.
func (t *Tx) SetProposalClientStatus(ctx context.Context, id uuid.UUID, status string, at time.Time) error {
	tag, err := t.tx.Exec(ctx, `UPDATE job.proposals SET client_status = $2, client_status_at = $3 WHERE id = $1`, id, status, at)
	if err != nil {
		return fmt.Errorf("Tx.SetProposalClientStatus: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return fmt.Errorf("Tx.SetProposalClientStatus: %w", ErrNotFound)
	}
	return nil
}

// SubmittedFreelancerIDs lists the freelancers with a live proposal on the job, oldest first. It has
// no limit (unlike SubmittedProposals): job.closed must reach every applicant.
func (t *Tx) SubmittedFreelancerIDs(ctx context.Context, jobID uuid.UUID) ([]uuid.UUID, error) {
	rows, err := t.tx.Query(ctx, `SELECT freelancer_id FROM job.proposals
		WHERE job_id = $1 AND status = 'submitted' ORDER BY created_at, id`, jobID)
	if err != nil {
		return nil, fmt.Errorf("Tx.SubmittedFreelancerIDs: %w", err)
	}
	ids, err := pgx.CollectRows(rows, pgx.RowTo[uuid.UUID])
	if err != nil {
		return nil, fmt.Errorf("Tx.SubmittedFreelancerIDs: %w", err)
	}
	return ids, nil
}

// JobRef reads the owner and title of a job without locking it, soft-deleted jobs included: a
// freelancer can still withdraw a proposal on a job its owner has deleted.
func (t *Tx) JobRef(ctx context.Context, id uuid.UUID) (clientID uuid.UUID, title string, err error) {
	err = t.tx.QueryRow(ctx, `SELECT client_id, title FROM job.jobs WHERE id = $1`, id).Scan(&clientID, &title)
	if errors.Is(err, pgx.ErrNoRows) {
		return uuid.Nil, "", fmt.Errorf("Tx.JobRef: %w", ErrNotFound)
	}
	if err != nil {
		return uuid.Nil, "", fmt.Errorf("Tx.JobRef: %w", err)
	}
	return clientID, title, nil
}

// SubmittedProposals lists a job's live (not withdrawn) proposals, newest first.
func (s *Store) SubmittedProposals(ctx context.Context, jobID uuid.UUID) ([]entity.Proposal, error) {
	rows, err := s.pool.Query(ctx, `SELECT `+proposalCols+` FROM job.proposals p
		WHERE p.job_id = $1 AND p.status = 'submitted' ORDER BY p.created_at DESC, p.id DESC LIMIT $2`, jobID, maxProposalList)
	if err != nil {
		return nil, fmt.Errorf("Store.SubmittedProposals: %w", err)
	}
	ps, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (entity.Proposal, error) { return scanProposal(r) })
	if err != nil {
		return nil, fmt.Errorf("Store.SubmittedProposals: %w", err)
	}
	return ps, nil
}

// ProposalWithJob is a proposal with the title and status of its job, and whether it ended with a
// terminated contract.
type ProposalWithJob struct {
	Proposal           entity.Proposal
	JobTitle           string
	JobStatus          string
	EndedByTermination bool
}

// ProposalsOf lists a freelancer's proposals of every status, newest first, with
// their job's title and status. Proposals on soft-deleted jobs are left out. EndedByTermination is
// derived from job.contracts: Terminate withdraws the freelancer's proposal like a withdrawal of their own.
func (s *Store) ProposalsOf(ctx context.Context, freelancerID uuid.UUID) ([]ProposalWithJob, error) {
	rows, err := s.pool.Query(ctx, `SELECT `+proposalCols+`, j.title, j.status,
		EXISTS (SELECT 1 FROM job.contracts c WHERE c.proposal_id = p.id AND c.status = 'terminated')
		FROM job.proposals p JOIN job.jobs j ON j.id = p.job_id
		WHERE p.freelancer_id = $1 AND j.deleted_at IS NULL ORDER BY p.created_at DESC, p.id DESC LIMIT $2`,
		freelancerID, maxProposalList)
	if err != nil {
		return nil, fmt.Errorf("Store.ProposalsOf: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (ProposalWithJob, error) {
		var x ProposalWithJob
		p := &x.Proposal
		err := r.Scan(&p.ID, &p.JobID, &p.FreelancerID, &p.PriceVND, &p.Days, &p.CoverLetter, &p.Flags, &p.Status,
			&p.ClientStatus, &p.ClientStatusAt, &p.ReconfirmRevision, &p.ReconfirmedAt, &p.CreatedAt, &p.UpdatedAt, &p.WithdrawnAt,
			&x.JobTitle, &x.JobStatus, &x.EndedByTermination)
		return x, err
	})
	if err != nil {
		return nil, fmt.Errorf("Store.ProposalsOf: %w", err)
	}
	return out, nil
}

// ApplicantsCount counts the submitted proposals of the given jobs with one query.
// Jobs without any are absent from the map (read as 0).
func (s *Store) ApplicantsCount(ctx context.Context, jobIDs []uuid.UUID) (map[uuid.UUID]int, error) {
	out := make(map[uuid.UUID]int, len(jobIDs))
	if len(jobIDs) == 0 {
		return out, nil
	}
	rows, err := s.pool.Query(ctx, `SELECT job_id, count(*) FROM job.proposals
		WHERE job_id = ANY($1) AND status = 'submitted' GROUP BY job_id`, jobIDs)
	if err != nil {
		return nil, fmt.Errorf("Store.ApplicantsCount: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var id uuid.UUID
		var n int
		if err := rows.Scan(&id, &n); err != nil {
			return nil, fmt.Errorf("Store.ApplicantsCount: %w", err)
		}
		out[id] = n
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("Store.ApplicantsCount: %w", err)
	}
	return out, nil
}
