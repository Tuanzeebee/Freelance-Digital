package usecase

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/repository"
)

// Invitation limits (spec 2026-10-20-dot1 D7).
const (
	maxInvitesPerCall = 20
	maxInvitesPerDay  = 20 // per job, sliding 24 hours on created_at
	maxInvitesPerJob  = 50
	maxInviteMessage  = 500 // characters after trimming
	maxMyInvitations  = 100
	inviteWindow      = 24 * time.Hour
)

// Invitation statuses (CHECK of job.invitations.status).
const (
	inviteInvited  = "invited"
	inviteApplied  = "applied"
	inviteDeclined = "declined"
)

// SkippedInvite is a freelancer a call did not invite, and why: already_invited, already_applied
// (a live proposal) or own_account (the job's owner).
type SkippedInvite struct {
	FreelancerID uuid.UUID `json:"freelancer_id"`
	Reason       string    `json:"reason"`
}

// InviteResult is what one Invite call did.
type InviteResult struct {
	Invited []entity.Invitation `json:"invited"`
	Skipped []SkippedInvite     `json:"skipped"`
}

// InvitationWithJob is one of a freelancer's invitations with the title and status of its job.
type InvitationWithJob struct {
	Invitation *entity.Invitation `json:"invitation"`
	JobTitle   string             `json:"job_title"`
	JobStatus  string             `json:"job_status"`
}

// InvitationUsecase lets a job's owner invite freelancers to apply, and the freelancers see or decline them.
type InvitationUsecase struct {
	store *repository.Store
	now   func() time.Time
}

// NewInvitationUsecase returns an InvitationUsecase. Timestamps are UTC at Postgres precision.
func NewInvitationUsecase(store *repository.Store) *InvitationUsecase {
	return &InvitationUsecase{store: store, now: func() time.Time { return time.Now().UTC().Truncate(time.Microsecond) }}
}

// validateInvite checks the batch size and the message: at most 500 characters, no control
// characters, and no contact details or links (nobody moderates a message, so it is refused, not flagged).
func validateInvite(ids []uuid.UUID, message string) error {
	c := checker{f: map[string]string{}}
	if len(ids) == 0 || len(ids) > maxInvitesPerCall {
		c.fail("freelancer_ids", fmt.Sprintf("1 to %d freelancers per call", maxInvitesPerCall))
	}
	if !utf8.ValidString(message) {
		c.fail("message", "contains invalid UTF-8")
	}
	c.text("message", message, 0, maxInviteMessage)
	if _, bad := c.f["message"]; !bad && len(LinkFlags(message)) > 0 {
		c.fail("message", "contact details and links are not allowed")
	}
	if len(c.f) == 0 {
		return nil
	}
	return &ValidationError{Fields: c.f}
}

// Invite asks freelancers to apply to the owner's open job. Ids repeated in the request count once;
// someone already invited, with a live proposal, whose contract on the job was terminated, or the owner
// is skipped. Under the job's row lock, a batch that would pass 20 invitations in 24 hours or 50 in all
// is refused whole (*InvitationLimitError) and nothing is written. One job.invitation_created names the invited ones.
func (u *InvitationUsecase) Invite(ctx context.Context, v Viewer, jobID uuid.UUID, ids []uuid.UUID, message string) (*InviteResult, error) {
	if !v.isClient() {
		return nil, ErrForbidden
	}
	message = strings.TrimSpace(message)
	if err := validateInvite(ids, message); err != nil {
		return nil, fmt.Errorf("InvitationUsecase.Invite: %w", err)
	}
	unique := slices.Compact(slices.SortedFunc(slices.Values(ids), func(a, b uuid.UUID) int { return strings.Compare(a.String(), b.String()) }))
	out := &InviteResult{Invited: []entity.Invitation{}, Skipped: []SkippedInvite{}}
	err := u.store.InTx(ctx, func(tx *repository.Tx) error {
		j, err := lockJob(ctx, tx, jobID)
		if err != nil {
			return err
		}
		if j.ClientID != v.AccountID {
			return ErrNotFound
		}
		if j.Status != statusOpen {
			return ErrInvalidState
		}
		invited, err := tx.InvitedAmong(ctx, jobID, unique)
		if err != nil {
			return err
		}
		applicants, err := tx.SubmittedFreelancerIDs(ctx, jobID)
		if err != nil {
			return err
		}
		former, err := tx.TerminatedAmong(ctx, jobID, unique)
		if err != nil {
			return err
		}
		var fresh []uuid.UUID
		for _, id := range unique {
			switch {
			case id == j.ClientID:
				out.Skipped = append(out.Skipped, SkippedInvite{id, "own_account"})
			case former[id]: // their contract on this job was terminated: they never come back to it (Đợt 3 B7)
				out.Skipped = append(out.Skipped, SkippedInvite{id, "former_contractor"})
			case invited[id]:
				out.Skipped = append(out.Skipped, SkippedInvite{id, "already_invited"})
			case slices.Contains(applicants, id):
				out.Skipped = append(out.Skipped, SkippedInvite{id, "already_applied"})
			default:
				fresh = append(fresh, id)
			}
		}
		if len(fresh) == 0 {
			return nil
		}
		now := u.now()
		recent, total, err := tx.InvitationCounts(ctx, jobID, now.Add(-inviteWindow))
		if err != nil {
			return err
		}
		if recent+len(fresh) > maxInvitesPerDay || total+len(fresh) > maxInvitesPerJob {
			return &InvitationLimitError{DailyLeft: max(0, maxInvitesPerDay-recent), TotalLeft: max(0, maxInvitesPerJob-total)}
		}
		for _, id := range fresh {
			i := entity.Invitation{ID: uuid.New(), JobID: jobID, FreelancerID: id, InvitedBy: v.AccountID, Message: message,
				Status: inviteInvited, CreatedAt: now, UpdatedAt: now}
			if err := tx.InsertInvitation(ctx, &i); err != nil {
				return err
			}
			out.Invited = append(out.Invited, i)
		}
		ev := jobEvent{JobID: j.ID, JobTitle: j.Title, ClientID: j.ClientID, FreelancerIDs: fresh}
		return enqueueJobEvent(ctx, tx, TopicInvitationCreated, ev)
	})
	if err != nil {
		return nil, fmt.Errorf("InvitationUsecase.Invite: %w", err)
	}
	return out, nil
}

// ForJob lists the invitations of the owner's job, newest first; for anyone else the job does not exist.
func (u *InvitationUsecase) ForJob(ctx context.Context, v Viewer, jobID uuid.UUID) ([]entity.Invitation, error) {
	j, err := u.store.JobByID(ctx, jobID)
	if errors.Is(err, repository.ErrNotFound) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("InvitationUsecase.ForJob: %w", err)
	}
	if j.ClientID != v.AccountID {
		return nil, ErrNotFound
	}
	out, err := u.store.JobInvitations(ctx, jobID)
	if err != nil {
		return nil, fmt.Errorf("InvitationUsecase.ForJob: %w", err)
	}
	if out == nil {
		out = []entity.Invitation{}
	}
	return out, nil
}

// Mine lists the freelancer's latest 100 invitations, newest first, with each job's title and
// status; invitations to deleted jobs are hidden.
func (u *InvitationUsecase) Mine(ctx context.Context, v Viewer) ([]InvitationWithJob, error) {
	if !v.isFreelancer() {
		return nil, ErrForbidden
	}
	rows, err := u.store.InvitationsOf(ctx, v.AccountID, maxMyInvitations)
	if err != nil {
		return nil, fmt.Errorf("InvitationUsecase.Mine: %w", err)
	}
	out := make([]InvitationWithJob, len(rows))
	for i := range rows {
		out[i] = InvitationWithJob{Invitation: &rows[i].Invitation, JobTitle: rows[i].JobTitle, JobStatus: rows[i].JobStatus}
	}
	return out, nil
}

// Decline turns down an invited or viewed invitation. Declining again returns it unchanged; an
// applied one is ErrInvalidState; someone else's is ErrNotFound.
func (u *InvitationUsecase) Decline(ctx context.Context, v Viewer, id uuid.UUID) (*entity.Invitation, error) {
	var out *entity.Invitation
	err := u.store.InTx(ctx, func(tx *repository.Tx) error {
		i, err := tx.LockInvitation(ctx, id)
		if errors.Is(err, repository.ErrNotFound) {
			return ErrNotFound
		}
		if err != nil {
			return err
		}
		if i.FreelancerID != v.AccountID {
			return ErrNotFound
		}
		out = i
		switch i.Status {
		case inviteDeclined:
			return nil
		case inviteApplied:
			return ErrInvalidState
		}
		now := u.now()
		i.Status, i.UpdatedAt = inviteDeclined, now
		return tx.SetInvitationStatus(ctx, i.ID, inviteDeclined, now)
	})
	if err != nil {
		return nil, fmt.Errorf("InvitationUsecase.Decline: %w", err)
	}
	return out, nil
}
