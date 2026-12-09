package usecase

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"

	profanity "github.com/Tuanzeebee/Freelance-Digital/packages/go-profanity"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/repository"
)

// Proposal statuses (CHECK constraint of job.proposals).
const (
	proposalSubmitted = "submitted"
	proposalWithdrawn = "withdrawn"
)

// Client-side proposal statuses (CHECK of job.proposals.client_status, spec 2026-10-20-dot1 D4).
const (
	clientNew         = "new"
	clientViewed      = "viewed"
	clientShortlisted = "shortlisted"
	clientRejected    = "rejected"
)

// Cover letter length in characters (ADR-008 limits).
const (
	minCoverLetter = 50
	maxCoverLetter = 1000
)

// ProposalInput is what a freelancer sends to apply.
type ProposalInput struct {
	PriceVND    int64
	Days        int
	CoverLetter string
}

// ProposalWithJob is one of a freelancer's own proposals with the title and
// status of the job it was sent to. EndedByTermination tells a proposal withdrawn because its
// contract was terminated from one the freelancer withdrew (ADR-019, owner decision 2).
type ProposalWithJob struct {
	Proposal           *entity.Proposal `json:"proposal"`
	JobTitle           string           `json:"job_title"`
	JobStatus          string           `json:"job_status"`
	EndedByTermination bool             `json:"ended_by_termination"`
}

// ProposalUsecase runs the minimal proposal flow: apply, withdraw, list.
// Accepting a proposal and hiring are deferred (ADR-008 D13).
type ProposalUsecase struct {
	store *repository.Store
	now   func() time.Time
}

// NewProposalUsecase returns a ProposalUsecase. Timestamps are UTC at Postgres precision.
func NewProposalUsecase(store *repository.Store) *ProposalUsecase {
	return &ProposalUsecase{store: store, now: func() time.Time { return time.Now().UTC().Truncate(time.Microsecond) }}
}

// validateProposal checks the proposal limits: price, days and cover letter (characters after trimming).
func validateProposal(in ProposalInput) error {
	c := checker{f: map[string]string{}, publish: true}
	if !utf8.ValidString(in.CoverLetter) {
		c.fail("cover_letter", "contains invalid UTF-8")
	}
	c.text("cover_letter", in.CoverLetter, minCoverLetter, maxCoverLetter)
	checkTerms(&c, in.PriceVND, in.Days)
	if len(c.f) == 0 {
		return nil
	}
	return &ValidationError{Fields: c.f}
}

// checkTerms checks a proposal's price and days, the part a reconfirmation may change.
func checkTerms(c *checker, priceVND int64, days int) {
	c.amount("price_vnd", priceVND, minBudgetVND, maxBudgetVND)
	c.amount("days", int64(days), 1, maxDays)
}

// Submit applies to an open job as a freelancer. The owner cannot apply to their
// own job; an nda job needs the freelancer's signature on its current NDA text
// (ErrNDARequired); a second live proposal is refused by the unique index, so two parallel
// submits cannot both win. The cover letter's links are flagged like a job's.
func (u *ProposalUsecase) Submit(ctx context.Context, v Viewer, jobID uuid.UUID, in ProposalInput) (*entity.Proposal, error) {
	if !v.isFreelancer() {
		return nil, ErrForbidden
	}
	in.CoverLetter = profanity.Mask(strings.TrimSpace(in.CoverLetter)) // ADR-067
	if err := validateProposal(in); err != nil {
		return nil, fmt.Errorf("ProposalUsecase.Submit: %w", err)
	}
	now := u.now()
	p := &entity.Proposal{ID: uuid.New(), JobID: jobID, FreelancerID: v.AccountID, PriceVND: in.PriceVND, Days: in.Days,
		CoverLetter: in.CoverLetter, Flags: LinkFlags(in.CoverLetter), Status: proposalSubmitted, ClientStatus: clientNew,
		CreatedAt: now, UpdatedAt: now}
	if p.Flags == nil {
		p.Flags = []string{}
	}
	err := u.store.InTx(ctx, func(tx *repository.Tx) error {
		// ponytail: the job row lock also serialises submits to one job against each other and against Close;
		// a FOR SHARE lock would let them run in parallel if one job ever gets applicants by the thousand.
		j, err := lockJob(ctx, tx, jobID)
		if err != nil {
			return err
		}
		if j.ClientID == v.AccountID {
			return ErrOwnJob
		}
		// a freelancer whose contract on this job was terminated never applies to it again (Q7),
		// checked before the status: the job is still closed right after the termination
		if gone, err := tx.TerminatedOn(ctx, jobID, v.AccountID); err != nil {
			return err
		} else if gone {
			return ErrTerminatedOnJob
		}
		if j.Status != statusOpen {
			return ErrInvalidState
		}
		if j.Visibility == visNDA {
			signed, err := tx.HasCurrentNDAAcceptance(ctx, jobID, v.AccountID)
			if err != nil {
				return err
			}
			if !signed {
				return ErrNDARequired
			}
		}
		if err = tx.InsertProposal(ctx, p); errors.Is(err, repository.ErrActiveProposal) {
			return ErrAlreadyApplied
		}
		if err != nil {
			return err
		}
		if err = tx.MarkInvitationApplied(ctx, jobID, v.AccountID, now); err != nil {
			return err
		}
		return enqueueJobEvent(ctx, tx, TopicProposalSubmitted, proposalEvent(j.ID, j.Title, j.ClientID, p))
	})
	if err != nil {
		return nil, fmt.Errorf("ProposalUsecase.Submit: %w", err)
	}
	return p, nil
}

// Withdraw takes the freelancer's own proposal back, which frees the slot to apply again.
// It works on a closed job too (closing never touches proposals). Repeating it returns
// the withdrawn proposal unchanged; someone else's proposal is ErrNotFound.
func (u *ProposalUsecase) Withdraw(ctx context.Context, v Viewer, id uuid.UUID) (*entity.Proposal, error) {
	if !v.isFreelancer() {
		return nil, ErrForbidden
	}
	var out *entity.Proposal
	err := u.store.InTx(ctx, func(tx *repository.Tx) error {
		// The job first, like the contract writes (job, contract, proposal). A soft-deleted job has no
		// live contract left (Delete cancelled it), so it is not locked.
		jobID, err := tx.ProposalJobID(ctx, id)
		if errors.Is(err, repository.ErrNotFound) {
			return ErrNotFound
		}
		if err != nil {
			return err
		}
		j, err := lockJob(ctx, tx, jobID)
		if err != nil && !errors.Is(err, ErrNotFound) {
			return err
		}
		p, err := tx.LockProposal(ctx, id)
		if errors.Is(err, repository.ErrNotFound) {
			return ErrNotFound
		}
		if err != nil {
			return err
		}
		if p.FreelancerID != v.AccountID {
			return ErrNotFound
		}
		out = p
		if p.Status == proposalWithdrawn {
			return nil
		}
		now := u.now()
		p.Status, p.WithdrawnAt, p.UpdatedAt = proposalWithdrawn, ptr(now), now
		if err = tx.SaveProposal(ctx, p); err != nil {
			return err
		}
		// a draft or sent contract on this proposal could never be signed now: end it and tell the client
		if j != nil {
			if err := cancelContractOfProposal(ctx, tx, j, p.ID, now); err != nil {
				return err
			}
		}
		// Not lockJob: the job may be soft-deleted by now, and the owner and title are all the event needs.
		clientID, title, err := tx.JobRef(ctx, p.JobID)
		if err != nil {
			return err
		}
		return enqueueJobEvent(ctx, tx, TopicProposalWithdrawn, proposalEvent(p.JobID, title, clientID, p))
	})
	if err != nil {
		return nil, fmt.Errorf("ProposalUsecase.Withdraw: %w", err)
	}
	return out, nil
}

// Reconfirm keeps the freelancer's proposal after an important edit of the job (spec D13). revision is the
// one they read: if the client edited again meanwhile it is ErrJobChanged and they read the changes again. Price
// and days may change within the usual limits; the cover letter stays. Nothing pending, a withdrawn or rejected
// proposal, or a job no longer open is ErrInvalidState; someone else's proposal is ErrNotFound.
func (u *ProposalUsecase) Reconfirm(ctx context.Context, v Viewer, proposalID uuid.UUID, revision int, priceVND int64, days int) (*entity.Proposal, error) {
	if !v.isFreelancer() {
		return nil, ErrForbidden
	}
	c := checker{f: map[string]string{}, publish: true}
	if checkTerms(&c, priceVND, days); len(c.f) > 0 {
		return nil, fmt.Errorf("ProposalUsecase.Reconfirm: %w", &ValidationError{Fields: c.f})
	}
	var out *entity.Proposal
	err := u.store.InTx(ctx, func(tx *repository.Tx) error {
		// the job first, like Update, which locks it before it flags the proposals
		jobID, err := tx.ProposalJobID(ctx, proposalID)
		if errors.Is(err, repository.ErrNotFound) {
			return ErrNotFound
		}
		if err != nil {
			return err
		}
		j, err := lockJob(ctx, tx, jobID)
		if err != nil {
			return err
		}
		p, err := tx.LockProposal(ctx, proposalID)
		if err != nil {
			return err
		}
		if p.FreelancerID != v.AccountID {
			return ErrNotFound
		}
		if p.ReconfirmRevision == nil || p.Status != proposalSubmitted || p.ClientStatus == clientRejected || j.Status != statusOpen {
			return ErrInvalidState
		}
		// keeping the proposal commits to the job again, so an nda job needs its current NDA, as in Submit
		if j.Visibility == visNDA {
			signed, err := tx.HasCurrentNDAAcceptance(ctx, j.ID, v.AccountID)
			if err != nil {
				return err
			}
			if !signed {
				return ErrNDARequired
			}
		}
		if *p.ReconfirmRevision != revision {
			return ErrJobChanged
		}
		now := u.now()
		p.PriceVND, p.Days, p.ReconfirmRevision, p.ReconfirmedAt, p.UpdatedAt = priceVND, days, nil, &now, now
		out = p
		return tx.SaveReconfirm(ctx, p)
	})
	if err != nil {
		return nil, fmt.Errorf("ProposalUsecase.Reconfirm: %w", err)
	}
	return out, nil
}

// SetClientStatus records the owner's triage of a live proposal on their open job (spec D4): viewed
// (also how a shortlist is undone), shortlisted or rejected. Rejected is final, and it is the only
// status the freelancer hears about (job.proposal_rejected). Repeating the current status is a no-op.
// Anyone but the owner, or a proposal of another job, is ErrNotFound.
func (u *ProposalUsecase) SetClientStatus(ctx context.Context, v Viewer, jobID, proposalID uuid.UUID, status string) (*entity.Proposal, error) {
	switch status {
	case clientViewed, clientShortlisted, clientRejected:
	default:
		return nil, fmt.Errorf("ProposalUsecase.SetClientStatus: %w", &ValidationError{Fields: map[string]string{
			"status": "must be one of: viewed, shortlisted, rejected"}})
	}
	var out *entity.Proposal
	err := u.store.InTx(ctx, func(tx *repository.Tx) error {
		j, err := lockJob(ctx, tx, jobID)
		if err != nil {
			return err
		}
		if j.ClientID != v.AccountID {
			return ErrNotFound
		}
		p, err := tx.LockProposal(ctx, proposalID)
		if errors.Is(err, repository.ErrNotFound) || err == nil && p.JobID != jobID {
			return ErrNotFound
		}
		if err != nil {
			return err
		}
		out = p
		switch {
		case p.ClientStatus == status:
			return nil
		case j.Status != statusOpen || p.Status != proposalSubmitted || p.ClientStatus == clientRejected:
			return ErrInvalidState
		}
		now := u.now()
		if err = tx.SetProposalClientStatus(ctx, p.ID, status, now); err != nil {
			return err
		}
		p.ClientStatus, p.ClientStatusAt = status, ptr(now)
		if status != clientRejected {
			return nil
		}
		return enqueueJobEvent(ctx, tx, TopicProposalRejected, proposalEvent(j.ID, j.Title, j.ClientID, p))
	})
	if err != nil {
		return nil, fmt.Errorf("ProposalUsecase.SetClientStatus: %w", err)
	}
	return out, nil
}

// ListForJob lists the submitted proposals of a job, newest first. Only the job's
// owner may read them; for anyone else the job does not exist (no existence leak).
func (u *ProposalUsecase) ListForJob(ctx context.Context, v Viewer, jobID uuid.UUID) ([]entity.Proposal, error) {
	j, err := u.store.JobByID(ctx, jobID)
	if errors.Is(err, repository.ErrNotFound) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("ProposalUsecase.ListForJob: %w", err)
	}
	if j.ClientID != v.AccountID {
		return nil, ErrNotFound
	}
	ps, err := u.store.SubmittedProposals(ctx, jobID)
	if err != nil {
		return nil, fmt.Errorf("ProposalUsecase.ListForJob: %w", err)
	}
	if ps == nil {
		ps = []entity.Proposal{}
	}
	return ps, nil
}

// ListMine lists the freelancer's own proposals of every status, newest first, with
// the title and status of each job. Proposals on deleted jobs are hidden.
func (u *ProposalUsecase) ListMine(ctx context.Context, v Viewer) ([]ProposalWithJob, error) {
	if !v.isFreelancer() {
		return nil, ErrForbidden
	}
	rows, err := u.store.ProposalsOf(ctx, v.AccountID)
	if err != nil {
		return nil, fmt.Errorf("ProposalUsecase.ListMine: %w", err)
	}
	out := make([]ProposalWithJob, len(rows))
	for i := range rows {
		out[i] = ProposalWithJob{Proposal: &rows[i].Proposal, JobTitle: rows[i].JobTitle, JobStatus: rows[i].JobStatus,
			EndedByTermination: rows[i].EndedByTermination}
	}
	return out, nil
}
