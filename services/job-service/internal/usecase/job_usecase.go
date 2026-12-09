package usecase

import (
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"log"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"
	profanity "github.com/Tuanzeebee/Freelance-Digital/packages/go-profanity"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/repository"
)

// Job statuses (CHECK constraint of job.jobs).
const (
	statusDraft  = "draft"
	statusOpen   = "open"
	statusClosed = "closed"
)

const (
	defaultPageSize = 20
	maxPageSize     = 50
	maxCloseReason  = 200
	maxSearchRunes  = 100 // ListOpen: longest q
	maxSearchSkills = 15  // ListOpen: most skills in one filter
)

// JobSettings are the anti-abuse limits of job posting.
type JobSettings struct {
	JobsPerDay   int           // new jobs per client per 24h
	StrikeLimit  int           // malicious files within StrikeWindow that lock posting
	StrikeWindow time.Duration // look-back of the strike count
	RescanAfter  time.Duration // verdicts later than this after upload are re-scans, not strikes
}

// JobView is a job with its visible files and its number of submitted proposals.
// Access is "full", or "summary" when the details of an nda job were left out.
type JobView struct {
	Job             *entity.Job         `json:"job"`
	Attachments     []entity.Attachment `json:"attachments"`
	ApplicantsCount int                 `json:"applicants_count"`
	Access          string              `json:"access"`
	// Logo is the owner's newest logo file in any moderation state (Get only), for the wizard (ADR-035).
	Logo *entity.Attachment `json:"logo,omitempty"`
	// Match is the stored AI matching result summary (ListMine only, ADR-058): Manage Jobs links to it.
	Match *entity.MatchSummary `json:"match,omitempty"`
}

// Page is one keyset page; NextCursor is empty on the last page.
type Page[T any] struct {
	Items      []T    `json:"items"`
	NextCursor string `json:"next_cursor,omitempty"`
}

// OpenFilter narrows the public job list. Limit defaults to 20 and is capped at 50.
type OpenFilter struct {
	Category, Q, Cursor string
	Skills              []string
	Limit               int
}

// JobUsecase runs the job lifecycle: draft, edit, publish, close, delete, read.
type JobUsecase struct {
	store *repository.Store
	cfg   JobSettings
	now   func() time.Time
	// Limits enforces the plan limit on publish and reopen (ADR-048 §7); nil = no limit.
	Limits *LimitUsecase
	// Receipts verifies billing's generation receipts for MCP drafts (ADR-060); nil = drafts off.
	Receipts *goauth.ReceiptVerifier
	// WebBaseURL is where a draft's edit link points (https://provaspace.app).
	WebBaseURL string
}

// NewJobUsecase returns a JobUsecase. Timestamps are UTC at Postgres precision.
// It panics on a non-positive strike setting or RescanAfter: a zero value
// would silently turn the posting block off, so main must fail at startup.
func NewJobUsecase(store *repository.Store, cfg JobSettings) *JobUsecase {
	mustStrikeSettings("NewJobUsecase", cfg.StrikeLimit, cfg.StrikeWindow, cfg.RescanAfter)
	return &JobUsecase{store: store, cfg: cfg, now: func() time.Time { return time.Now().UTC().Truncate(time.Microsecond) }}
}

func ptr[T any](v T) *T { return &v }

// CreateDraft stores a new draft for a client, subject to the posting lock and the daily quota.
func (u *JobUsecase) CreateDraft(ctx context.Context, v Viewer, in JobInput) (*entity.Job, error) {
	return u.createDraft(ctx, v, in, uuid.Nil)
}

// createDraft is CreateDraft; a non-nil gen records the AI generation the draft came from, one
// draft per generation (ADR-060), checked under the same posting lock before the quota.
func (u *JobUsecase) createDraft(ctx context.Context, v Viewer, in JobInput, gen uuid.UUID) (*entity.Job, error) {
	if !v.isClient() {
		return nil, ErrForbidden
	}
	in = tidy(in)
	if err := ValidateDraft(in); err != nil {
		return nil, fmt.Errorf("JobUsecase.CreateDraft: %w", err)
	}
	now := u.now()
	j := &entity.Job{ID: uuid.New(), ClientID: v.AccountID, Status: statusDraft, CreatedAt: now, UpdatedAt: now}
	if err := applyInput(j, in); err != nil {
		return nil, fmt.Errorf("JobUsecase.CreateDraft: %w", err)
	}
	err := u.store.InTx(ctx, func(tx *repository.Tx) error {
		// Strike check, quota count and insert must not interleave with the same account's other creates.
		if err := tx.LockPosting(ctx, v.AccountID); err != nil {
			return err
		}
		if gen != uuid.Nil {
			if err := draftExists(ctx, tx, gen, u.WebBaseURL); err != nil {
				return err
			}
		}
		if err := checkNotBlocked(ctx, tx, v.AccountID, now, u.cfg.StrikeLimit, u.cfg.StrikeWindow, u.cfg.RescanAfter); err != nil {
			return err
		}
		n, err := tx.CountJobsSince(ctx, v.AccountID, now.Add(-24*time.Hour))
		if err != nil {
			return err
		}
		if n >= u.cfg.JobsPerDay {
			return ErrRateLimited
		}
		if err := tx.InsertJob(ctx, j); err != nil || gen == uuid.Nil {
			return err
		}
		return tx.SetSourceGeneration(ctx, j.ID, gen)
	})
	if err != nil {
		return nil, fmt.Errorf("JobUsecase.CreateDraft: %w", err)
	}
	return j, nil
}

// Update replaces the whole content of the owner's draft or open job. An open
// job must stay publishable, and its flags are recomputed so an edit cannot
// sneak a contact link past moderation.
func (u *JobUsecase) Update(ctx context.Context, v Viewer, id uuid.UUID, in JobInput) (*entity.Job, error) {
	if !v.isClient() {
		return nil, ErrForbidden
	}
	in = tidy(in)
	var out *entity.Job
	err := u.store.InTx(ctx, func(tx *repository.Tx) error {
		j, err := lockJob(ctx, tx, id)
		if err != nil {
			return err
		}
		if j.ClientID != v.AccountID {
			return ErrNotFound
		}
		now := u.now()
		switch j.Status {
		case statusDraft:
			err = ValidateDraft(in)
		case statusOpen:
			if err = ndaLocked(j, in); err == nil {
				err = ValidatePublish(in, now)
			}
		default:
			return ErrInvalidState
		}
		if err != nil {
			return err
		}
		if in.NDAFileID != nil && !sameID(in.NDAFileID, j.NDAFileID) {
			// the PDF NDA must be one of this job's NDA uploads (ADR-014 D6)
			a, err := lockAttachment(ctx, tx, j.ID, *in.NDAFileID)
			if errors.Is(err, ErrNotFound) || err == nil && a.Purpose != purposeNDA {
				return &ValidationError{Fields: map[string]string{"nda_file_id": "no such NDA file on this job"}}
			}
			if err != nil {
				return err
			}
		}
		before := *j // applyInput replaces the fields (never edits their slices in place)
		if err = applyInput(j, in); err != nil {
			return err
		}
		if j.Status == statusOpen {
			markFlagged(j, now)
		}
		j.UpdatedAt = now
		out = j
		if err = tx.SaveJob(ctx, j); err != nil || j.Status != statusOpen {
			return err
		}
		if err = recordRevision(ctx, tx, v.AccountID, &before, j, now); err != nil {
			return err
		}
		return requestMatching(ctx, tx, j, now, false) // only when the ranker input changed (ADR-058)
	})
	if err != nil {
		return nil, fmt.Errorf("JobUsecase.Update: %w", err)
	}
	return out, nil
}

// Publish opens the owner's draft. Repeating it on an open job returns that job.
// An nda job also needs confirmedHash: the hash of the NDA the client previewed
// (GET /jobs/:id/nda). It must match what is published, which becomes version 1
// with the client, time, IP and user agent of that confirmation (ADR-014 C2).
func (u *JobUsecase) Publish(ctx context.Context, v Viewer, id uuid.UUID, confirmedHash, userAgent string) (*entity.Job, error) {
	if !v.isClient() {
		return nil, ErrForbidden
	}
	var out *entity.Job
	err := u.store.InTx(ctx, func(tx *repository.Tx) error {
		j, err := lockJob(ctx, tx, id)
		if err != nil {
			return err
		}
		if j.ClientID != v.AccountID {
			return ErrNotFound
		}
		switch j.Status {
		case statusOpen:
			out = j
			return nil
		case statusClosed:
			return ErrInvalidState
		}
		now := u.now()
		if err = checkNotBlocked(ctx, tx, v.AccountID, now, u.cfg.StrikeLimit, u.cfg.StrikeWindow, u.cfg.RescanAfter); err != nil {
			return err
		}
		if err = ValidatePublish(inputOf(j), now); err != nil {
			return err
		}
		if err = u.Limits.checkSlot(ctx, tx, v.AccountID); err != nil {
			return err
		}
		pending, err := tx.PendingAttachmentIDs(ctx, j.ID)
		if err != nil {
			return err
		}
		if len(pending) > 0 {
			return &PendingError{IDs: pending}
		}
		j.Status, j.PublishedAt, j.UpdatedAt = statusOpen, ptr(now), now
		markFlagged(j, now)
		if j.Visibility == visNDA {
			// The hash is fixed here: from now on the NDA changes only through a new version (CreateNDAVersion).
			if j.NDAMode == "" {
				j.NDATemplate = ndaTemplateV1
			}
			hash, err := ndaHashOf(ctx, tx, j)
			if err != nil {
				return err
			}
			if err := confirmNDA(hash, confirmedHash); err != nil {
				return err
			}
			j.NDAHash, j.NDAVersion = hash, 1
			if err := tx.InsertNDAVersion(ctx, versionOf(j, 1, v, now, userAgent)); err != nil {
				return err
			}
		}
		out = j
		if err := tx.SaveJob(ctx, j); err != nil {
			return err
		}
		return requestMatching(ctx, tx, j, now, false) // first AI matching run (ADR-058)
	})
	if err != nil {
		return nil, fmt.Errorf("JobUsecase.Publish: %w", err)
	}
	return out, nil
}

// Close ends a draft or open job. The owner gives the reason; a moderator may
// close any job, and the reason is then prefixed so the owner can tell. Closing
// a closed job returns it unchanged. The job comes back whole, so a moderator who
// closes (or re-closes) an nda job has read its details: that read is logged in the
// same transaction (logRead), and when it cannot be logged nothing is closed.
// A real close also enqueues job.closed (events.go) with the freelancers whose proposal is live.
func (u *JobUsecase) Close(ctx context.Context, v Viewer, id uuid.UUID, reason string) (*entity.Job, error) {
	if !v.isClient() && !v.isModerator() {
		return nil, ErrForbidden
	}
	reason = strings.TrimSpace(reason)
	if n := utf8.RuneCountInString(reason); n < 1 || n > maxCloseReason || hasControl(reason) || !utf8.ValidString(reason) {
		return nil, fmt.Errorf("JobUsecase.Close: %w", &ValidationError{Fields: map[string]string{
			"reason": fmt.Sprintf("must be 1 to %d characters without control characters", maxCloseReason)}})
	}
	var out *entity.Job
	err := u.store.InTx(ctx, func(tx *repository.Tx) error {
		j, err := lockJob(ctx, tx, id)
		if err != nil {
			return err
		}
		owner := j.ClientID == v.AccountID
		if !owner && !v.isModerator() {
			return ErrNotFound
		}
		now := u.now()
		if !owner {
			if err := logRead(ctx, tx, j, AccessFull, &v, nil, now); err != nil {
				return err
			}
		}
		if j.Status == statusClosed {
			out = j
			return nil
		}
		closedBy, eventReason := closedByOwner, ""
		if !owner {
			closedBy, eventReason = closedByModeration, reason // the event has the reason without the stored prefix
			reason = "moderation: " + reason
		}
		j.Status, j.CloseReason, j.ClosedAt, j.UpdatedAt = statusClosed, reason, ptr(now), now
		out = j
		if err = tx.SaveJob(ctx, j); err != nil {
			return err
		}
		actor := partyClient
		if !owner {
			actor = roleModerator
		}
		if err := cancelLiveContract(ctx, tx, j, actor, now); err != nil {
			return err
		}
		applicants, err := tx.SubmittedFreelancerIDs(ctx, id)
		if err != nil {
			return err
		}
		return enqueueJobEvent(ctx, tx, TopicJobClosed, closedEvent(j, closedBy, eventReason, applicants))
	})
	if err != nil {
		return nil, fmt.Errorf("JobUsecase.Close: %w", err)
	}
	return out, nil
}

// Reopen opens again the owner's job that closed as hired when its latest contract was terminated
// (Đợt 3 B8), with deadline, required and checked as on publishing. In one transaction under the job
// lock: the job is open without a close reason, the reopening is recorded (job_reopenings), a new
// deadline becomes a revision that asks the live applicants to reconfirm (but no job.updated), and
// job.reopened tells the live applicants that were not rejected. Reopening an open job returns it
// unchanged; any other job is ErrInvalidState.
func (u *JobUsecase) Reopen(ctx context.Context, v Viewer, id uuid.UUID, deadline string) (*entity.Job, error) {
	if !v.isClient() {
		return nil, ErrForbidden
	}
	deadline = strings.TrimSpace(deadline)
	var out *entity.Job
	err := u.store.InTx(ctx, func(tx *repository.Tx) error {
		j, err := lockJob(ctx, tx, id)
		if err != nil {
			return err
		}
		if j.ClientID != v.AccountID {
			return ErrNotFound
		}
		if j.Status == statusOpen {
			out = j
			return nil
		}
		if j.Status != statusClosed || j.CloseReason != closeReasonHired {
			return ErrInvalidState
		}
		c, err := tx.LatestContractForJob(ctx, id) // after the job: the lock order of ContractUsecase.locked
		if errors.Is(err, repository.ErrNotFound) {
			return ErrInvalidState
		}
		if err != nil {
			return err
		}
		if c.Status != contractTerminated {
			return ErrInvalidState
		}
		// close_reason is free text an owner may type too: one terminated contract reopens its job once
		if again, err := tx.ReopenedAfter(ctx, c.ID); err != nil {
			return err
		} else if again {
			return ErrInvalidState
		}
		now := u.now()
		ch := &checker{f: map[string]string{}, publish: true}
		if ch.deadline(deadline, now); len(ch.f) > 0 {
			return &ValidationError{Fields: ch.f}
		}
		if err = u.Limits.checkSlot(ctx, tx, v.AccountID); err != nil {
			return err
		}
		before := *j
		j.Status, j.CloseReason, j.ClosedAt, j.Deadline, j.UpdatedAt = statusOpen, "", nil, deadline, now
		out = j
		if err = tx.SaveJob(ctx, j); err != nil {
			return err
		}
		if err = tx.InsertJobReopening(ctx, &entity.JobReopening{ID: uuid.New(), JobID: j.ID, ContractID: c.ID,
			ActorID: v.AccountID, DeadlineBefore: before.Deadline, DeadlineAfter: deadline, At: now}); err != nil {
			return err
		}
		rev, err := addRevision(ctx, tx, v.AccountID, &before, j, now)
		if err != nil {
			return err
		}
		ids, err := tx.ActiveApplicantIDs(ctx, j.ID)
		if err != nil || len(ids) == 0 {
			return err
		}
		ev := jobEvent{JobID: j.ID, JobTitle: j.Title, ClientID: j.ClientID, ChangedFields: changedFields(rev),
			Important: ptr(rev != nil && rev.Important), ApplicantIDs: ids}
		if rev != nil {
			ev.Revision = rev.Revision
		}
		return enqueueJobEvent(ctx, tx, TopicJobReopened, ev)
	})
	if err != nil {
		return nil, fmt.Errorf("JobUsecase.Reopen: %w", err)
	}
	return out, nil
}

// Delete soft-deletes the owner's job in any state. Deleting an open job that has live proposals
// also enqueues job.closed, because the applicants lose the job (a closed job told them already).
func (u *JobUsecase) Delete(ctx context.Context, v Viewer, id uuid.UUID) error {
	if !v.isClient() {
		return ErrForbidden
	}
	err := u.store.InTx(ctx, func(tx *repository.Tx) error {
		j, err := lockJob(ctx, tx, id)
		if err != nil {
			return err
		}
		if j.ClientID != v.AccountID {
			return ErrNotFound
		}
		now := u.now()
		j.DeletedAt, j.UpdatedAt = ptr(now), now
		if err = tx.SaveJob(ctx, j); err != nil {
			return err
		}
		if err := cancelLiveContract(ctx, tx, j, partyClient, now); err != nil {
			return err
		}
		if j.Status != statusOpen { // a draft has no applicants and a closed job already told them
			return nil
		}
		applicants, err := tx.SubmittedFreelancerIDs(ctx, id)
		if err != nil || len(applicants) == 0 {
			return err
		}
		return enqueueJobEvent(ctx, tx, TopicJobClosed, closedEvent(j, closedByOwner, "", applicants))
	})
	if err != nil {
		return fmt.Errorf("JobUsecase.Delete: %w", err)
	}
	return nil
}

// Get returns a job as readAccess allows (v == nil is a guest): none of it is
// ErrNotFound, an nda job the viewer has not signed comes as its summary only.
// The owner sees every file that is not removed, everyone else only the clean ones.
// A read of an nda job's details by anyone but its owner is logged just before the
// view is returned (logRead); when the log cannot be written the view is not returned.
func (u *JobUsecase) Get(ctx context.Context, v *Viewer, id uuid.UUID) (*JobView, error) {
	j, access, err := u.readable(ctx, v, id)
	if err != nil {
		return nil, fmt.Errorf("JobUsecase.Get: %w", err)
	}
	views, err := u.views(ctx, []*entity.Job{j}, access != AccessOwner)
	if err != nil {
		return nil, fmt.Errorf("JobUsecase.Get: %w", err)
	}
	if access == AccessSummary {
		views[0] = summaryView(views[0])
	}
	if access == AccessOwner {
		logo, err := u.store.LatestLogo(ctx, j.ID)
		if err != nil && !errors.Is(err, repository.ErrNotFound) {
			return nil, fmt.Errorf("JobUsecase.Get: %w", err)
		}
		views[0].Logo = logo
	}
	if err := logRead(ctx, u.store, j, access, v, nil, u.now()); err != nil {
		return nil, fmt.Errorf("JobUsecase.Get: %w", err)
	}
	// An invited freelancer opened the job (spec 2026-10-20-dot1 D7). Best effort: the read never fails for it.
	if v != nil && access != AccessOwner && v.isFreelancer() {
		if err := u.store.MarkInvitationViewed(ctx, j.ID, v.AccountID, u.now()); err != nil {
			log.Printf("JobUsecase.Get: mark invitation viewed: %v", err)
		}
	}
	return &views[0], nil
}

// Stats counts the client's own live jobs for the Manage Jobs header (spec 2026-10-20-dot1 D2).
func (u *JobUsecase) Stats(ctx context.Context, v Viewer) (*entity.JobStats, error) {
	if !v.isClient() {
		return nil, ErrForbidden
	}
	st, err := u.store.JobStats(ctx, v.AccountID)
	if err != nil {
		return nil, fmt.Errorf("JobUsecase.Stats: %w", err)
	}
	return &st, nil
}

// ListMine pages the client's own jobs, newest first, optionally of one status.
func (u *JobUsecase) ListMine(ctx context.Context, v Viewer, status, cursor string) (*Page[JobView], error) {
	return u.listMine(ctx, v, status, cursor, defaultPageSize)
}

func (u *JobUsecase) listMine(ctx context.Context, v Viewer, status, cursor string, limit int) (*Page[JobView], error) {
	if !v.isClient() {
		return nil, ErrForbidden
	}
	if status != "" && !slices.Contains([]string{statusDraft, statusOpen, statusClosed}, status) {
		return nil, fmt.Errorf("JobUsecase.ListMine: %w", &ValidationError{Fields: map[string]string{
			"status": "must be one of: draft, open, closed"}})
	}
	after, err := decodeCursor(cursor)
	if err != nil {
		return nil, fmt.Errorf("JobUsecase.ListMine: %w", err)
	}
	js, err := u.store.MyJobs(ctx, v.AccountID, status, after, limit+1)
	if err != nil {
		return nil, fmt.Errorf("JobUsecase.ListMine: %w", err)
	}
	p, err := u.page(ctx, js, limit, false, func(j *entity.Job) time.Time { return j.CreatedAt })
	if err != nil {
		return nil, fmt.Errorf("JobUsecase.ListMine: %w", err)
	}
	ids := make([]uuid.UUID, len(p.Items))
	for i, it := range p.Items {
		ids[i] = it.Job.ID
	}
	sums, err := u.store.MatchSummaries(ctx, ids)
	if err != nil {
		return nil, fmt.Errorf("JobUsecase.ListMine: %w", err)
	}
	for i := range p.Items {
		if m, ok := sums[p.Items[i].Job.ID]; ok {
			p.Items[i].Match = &m
		}
	}
	return p, nil
}

// ListOpen pages the public open jobs, newest published first.
func (u *JobUsecase) ListOpen(ctx context.Context, f OpenFilter) (*Page[JobView], error) {
	if err := validateOpenFilter(f); err != nil {
		return nil, fmt.Errorf("JobUsecase.ListOpen: %w", err)
	}
	after, err := decodeCursor(f.Cursor)
	if err != nil {
		return nil, fmt.Errorf("JobUsecase.ListOpen: %w", err)
	}
	limit := f.Limit
	if limit <= 0 {
		limit = defaultPageSize
	}
	limit = min(limit, maxPageSize)
	js, err := u.store.OpenJobs(ctx, repository.OpenQuery{Category: f.Category, Q: strings.TrimSpace(f.Q), Skills: foldSkills(f.Skills)}, after, limit+1)
	if err != nil {
		return nil, fmt.Errorf("JobUsecase.ListOpen: %w", err)
	}
	p, err := u.page(ctx, js, limit, true, func(j *entity.Job) time.Time { return *j.PublishedAt })
	if err != nil {
		return nil, fmt.Errorf("JobUsecase.ListOpen: %w", err)
	}
	// ponytail: the list never shows the details of an nda job, not even to someone who signed (Q6).
	// Upgrade: one batched HasNDAAcceptance query per page, then keep the full view for the signed.
	for i, it := range p.Items {
		if it.Job.Visibility == visNDA {
			p.Items[i] = summaryView(it)
		}
	}
	return p, nil
}

// foldSkills lower-cases and de-duplicates a skill filter; the store compares skills case-insensitively.
func foldSkills(in []string) []string {
	out := make([]string, 0, len(in))
	for _, s := range in {
		if s = strings.ToLower(s); !slices.Contains(out, s) {
			out = append(out, s)
		}
	}
	return out
}

// ListFlagged is the moderation queue: open jobs with a risk flag, oldest flag first.
// A moderator needs the content to moderate, so the page is not redacted; that makes
// it a read of every nda job on it, and each one is logged as a view_details like a
// Get is (Q5, same one-hour dedupe, the moderator's IP). When a write fails no page is
// returned (fail closed).
func (u *JobUsecase) ListFlagged(ctx context.Context, v Viewer, cursor string) (*Page[JobView], error) {
	if !v.isModerator() {
		return nil, ErrForbidden
	}
	after, err := decodeCursor(cursor)
	if err != nil {
		return nil, fmt.Errorf("JobUsecase.ListFlagged: %w", err)
	}
	js, err := u.store.FlaggedJobs(ctx, after, defaultPageSize+1)
	if err != nil {
		return nil, fmt.Errorf("JobUsecase.ListFlagged: %w", err)
	}
	p, err := u.page(ctx, js, defaultPageSize, true, func(j *entity.Job) time.Time { return *j.FlaggedAt })
	if err != nil {
		return nil, fmt.Errorf("JobUsecase.ListFlagged: %w", err)
	}
	now := u.now()
	for _, it := range p.Items {
		access := AccessFull
		if it.Job.ClientID == v.AccountID { // a moderator reading their own job is its owner, who is not logged
			access = AccessOwner
		}
		if err := logRead(ctx, u.store, it.Job, access, &v, nil, now); err != nil {
			return nil, fmt.Errorf("JobUsecase.ListFlagged: %w", err)
		}
	}
	return p, nil
}

// --- helpers

// validateOpenFilter guards the public list: NUL and invalid UTF-8 make
// Postgres fail with SQLSTATE 22021, which would surface as a 500 on an
// unauthenticated endpoint. It also bounds q and the skills list.
func validateOpenFilter(f OpenFilter) error {
	fields := map[string]string{}
	unsafe := func(s string) bool { return hasControl(s) || !utf8.ValidString(s) }
	const badText = "contains control characters or invalid UTF-8"
	switch {
	case unsafe(f.Q):
		fields["q"] = badText
	case utf8.RuneCountInString(strings.TrimSpace(f.Q)) > maxSearchRunes:
		fields["q"] = fmt.Sprintf("at most %d characters", maxSearchRunes)
	}
	if f.Category != "" && !slices.Contains(categories, f.Category) {
		fields["category"] = "must be one of: " + strings.Join(categories, ", ")
	}
	switch {
	case len(f.Skills) > maxSearchSkills:
		fields["skills"] = fmt.Sprintf("at most %d items", maxSearchSkills)
	case slices.ContainsFunc(f.Skills, unsafe):
		fields["skills"] = badText
	}
	if len(fields) == 0 {
		return nil
	}
	return &ValidationError{Fields: fields}
}

// lockJob locks a live job, mapping "no such row" onto ErrNotFound.
func lockJob(ctx context.Context, tx *repository.Tx, id uuid.UUID) (*entity.Job, error) {
	j, err := tx.LockJob(ctx, id)
	if errors.Is(err, repository.ErrNotFound) {
		return nil, ErrNotFound
	}
	return j, err
}

// mustStrikeSettings is the startup guard of the posting lock: zero limit or
// window never blocks, and a zero rescanAfter makes every verdict a re-scan
// (no strikes at all).
func mustStrikeSettings(who string, limit int, window, rescanAfter time.Duration) {
	if limit <= 0 || window <= 0 || rescanAfter <= 0 {
		panic(fmt.Sprintf("%s: StrikeLimit, StrikeWindow and RescanAfter must be positive (got %d, %s, %s)", who, limit, window, rescanAfter))
	}
}

// checkNotBlocked enforces the posting lock shared by jobs and attachments:
// limit files rejected as malicious at upload within window (re-scan verdicts,
// which come at least rescanAfter after upload, do not count).
func checkNotBlocked(ctx context.Context, tx *repository.Tx, account uuid.UUID, now time.Time, limit int, window, rescanAfter time.Duration) error {
	n, err := tx.CountStrikes(ctx, account, now.Add(-window), rescanAfter)
	if err != nil {
		return err
	}
	if n >= limit {
		return ErrPostingBlocked
	}
	return nil
}

// markFlagged starts the moderation clock of an open job that carries flags
// and keeps the earliest mark; an edit that leaves no flags clears it, so the
// job leaves the moderation queue.
func markFlagged(j *entity.Job, now time.Time) {
	switch {
	case len(j.Flags) == 0:
		j.FlaggedAt = nil
	case j.FlaggedAt == nil:
		j.FlaggedAt = ptr(now)
	}
}

// tidy trims the free-text fields; enums and the date stay strict. It also
// reduces the confidentiality fields to what is stored: an empty visibility is
// public, the extra terms get the canonical spelling the NDA hash is taken over,
// and a job that is not nda keeps no penalty or extra terms.
func tidy(in JobInput) JobInput {
	in.Title, in.Description = strings.TrimSpace(in.Title), strings.TrimSpace(in.Description)
	in.TargetAudience, in.FigmaURL = strings.TrimSpace(in.TargetAudience), strings.TrimSpace(in.FigmaURL)
	in.Skills, in.Deliverables = trimAll(in.Skills), trimAll(in.Deliverables)
	in.Summary = strings.TrimSpace(in.Summary)
	// Offensive words are masked before anything is stored (ADR-067).
	in.Title, in.Description, in.TargetAudience = profanity.Mask(in.Title), profanity.Mask(in.Description), profanity.Mask(in.TargetAudience)
	in.Summary, in.Skills, in.Deliverables = profanity.Mask(in.Summary), maskAll(in.Skills), maskAll(in.Deliverables)
	if in.Visibility == "" {
		in.Visibility = visPublic
	}
	in.NDAExtraTerms = strings.TrimRight(canonicalText(in.NDAExtraTerms), "\n")
	if in.NDAArticles != nil {
		arts := make([]entity.NDAArticle, len(in.NDAArticles))
		for i, a := range in.NDAArticles {
			arts[i] = entity.NDAArticle{Title: strings.TrimSpace(a.Title), Body: strings.TrimRight(canonicalText(a.Body), "\n"), Locked: a.Locked}
		}
		in.NDAArticles = arts
	}
	// Keep only the fields the NDA mode uses (ADR-014): "" is the P0 nda-v1 text.
	switch {
	case in.Visibility != visNDA:
		in.NDAPenaltyVND, in.NDAExtraTerms = 0, ""
		in.NDAMode, in.NDATemplate, in.NDAArticles, in.NDAFileID = "", "", nil, nil
	case in.NDAMode == "":
		in.NDATemplate, in.NDAArticles, in.NDAFileID = "", nil, nil
	case in.NDAMode == ndaModeTemplate:
		in.NDAExtraTerms, in.NDAFileID = "", nil
	case in.NDAMode == ndaModeFile:
		in.NDAPenaltyVND, in.NDAExtraTerms, in.NDATemplate, in.NDAArticles = 0, "", "", nil
	}
	return in
}

// ndaLocked rejects an edit of an open job that would change what a freelancer
// may already have signed. It compares the stored fields with the request as
// tidy left it, so a client that re-sends the whole body unchanged, or a stray
// penalty on a public job, is not an error: only a value that would really change is.
func ndaLocked(j *entity.Job, in JobInput) error {
	const msg = "cannot change after publish"
	f := map[string]string{}
	if in.Visibility != j.Visibility {
		f["visibility"] = msg
	}
	if in.NDAPenaltyVND != j.NDAPenaltyVND {
		f["nda_penalty_vnd"] = msg
	}
	if in.NDAExtraTerms != j.NDAExtraTerms {
		f["nda_extra_terms"] = msg
	}
	// ADR-014: the NDA of an open job changes only through a confirmed new version.
	const versionMsg = "cannot change after publish; create a new NDA version"
	if in.NDAMode != j.NDAMode {
		f["nda_mode"] = versionMsg
	}
	if in.NDAMode != "" && in.NDATemplate != j.NDATemplate {
		f["nda_template"] = versionMsg
	}
	if !slices.Equal(in.NDAArticles, j.NDAArticles) {
		f["nda_articles"] = versionMsg
	}
	if !sameID(in.NDAFileID, j.NDAFileID) {
		f["nda_file_id"] = versionMsg
	}
	if len(f) == 0 {
		return nil
	}
	return &ValidationError{Fields: f}
}

func sameID(a, b *uuid.UUID) bool { return (a == nil) == (b == nil) && (a == nil || *a == *b) }

func maskAll(ss []string) []string {
	out := make([]string, len(ss))
	for i, s := range ss {
		out[i] = profanity.Mask(s)
	}
	return out
}

func trimAll(ss []string) []string {
	out := make([]string, len(ss))
	for i, s := range ss {
		out[i] = strings.TrimSpace(s)
	}
	return out
}

// applyInput copies validated input onto j, normalises the Figma link and
// recomputes the risk flags from every text the client wrote.
func applyInput(j *entity.Job, in JobInput) error {
	j.FigmaURL = ""
	if in.FigmaURL != "" {
		u, err := NormalizeFigmaURL(in.FigmaURL)
		if err != nil {
			return err
		}
		j.FigmaURL = u
	}
	j.Title, j.Category, j.ProjectType, j.Level = in.Title, in.Category, in.ProjectType, in.Level
	j.Skills, j.Description, j.Deliverables, j.TargetAudience = in.Skills, in.Description, in.Deliverables, in.TargetAudience
	j.BudgetType, j.BudgetMinVND, j.BudgetMaxVND = in.BudgetType, in.BudgetMinVND, in.BudgetMaxVND
	j.DurationDays, j.EffortDays, j.Deadline = in.DurationDays, in.EffortDays, in.Deadline
	j.Visibility, j.Summary, j.NDAPenaltyVND, j.NDAExtraTerms = in.Visibility, in.Summary, in.NDAPenaltyVND, in.NDAExtraTerms
	j.NDAMode, j.NDAArticles, j.NDAFileID = in.NDAMode, in.NDAArticles, in.NDAFileID
	// A published P0 job keeps nda-v1; a draft gets its template from the input ("" for P0, set at publish).
	if in.NDAMode != "" || j.PublishedAt == nil {
		j.NDATemplate = in.NDATemplate
	}
	articleText := make([]string, 0, 2*len(in.NDAArticles))
	for _, a := range in.NDAArticles {
		articleText = append(articleText, a.Title, a.Body)
	}
	j.Flags = LinkFlags(slices.Concat([]string{in.Title, in.Description, in.TargetAudience, in.Summary, in.NDAExtraTerms}, articleText, in.Deliverables, in.Skills)...)
	if j.Flags == nil {
		j.Flags = []string{}
	}
	return nil
}

// inputOf is the stored content of j as a JobInput, for ValidatePublish.
func inputOf(j *entity.Job) JobInput {
	return JobInput{Title: j.Title, Category: j.Category, ProjectType: j.ProjectType, Level: j.Level, Description: j.Description,
		TargetAudience: j.TargetAudience, FigmaURL: j.FigmaURL, BudgetType: j.BudgetType, Skills: j.Skills,
		Deliverables: j.Deliverables, BudgetMinVND: j.BudgetMinVND, BudgetMaxVND: j.BudgetMaxVND,
		DurationDays: j.DurationDays, EffortDays: j.EffortDays, Deadline: j.Deadline,
		Visibility: j.Visibility, Summary: j.Summary, NDAExtraTerms: j.NDAExtraTerms, NDAPenaltyVND: j.NDAPenaltyVND,
		NDAMode: j.NDAMode, NDATemplate: j.NDATemplate, NDAArticles: j.NDAArticles, NDAFileID: j.NDAFileID}
}

// views attaches the visible files and the applicant count to each job, one extra query each for the whole page.
func (u *JobUsecase) views(ctx context.Context, js []*entity.Job, cleanOnly bool) ([]JobView, error) {
	out := make([]JobView, len(js))
	if len(js) == 0 {
		return out, nil
	}
	ids := make([]uuid.UUID, len(js))
	for i, j := range js {
		ids[i] = j.ID
	}
	files, err := u.store.AttachmentsFor(ctx, ids, cleanOnly)
	if err != nil {
		return nil, err
	}
	applicants, err := u.store.ApplicantsCount(ctx, ids)
	if err != nil {
		return nil, err
	}
	for i, j := range js {
		out[i] = JobView{Job: j, Attachments: files[j.ID], ApplicantsCount: applicants[j.ID], Access: viewFull}
		if out[i].Attachments == nil {
			out[i].Attachments = []entity.Attachment{}
		}
	}
	return out, nil
}

// page cuts the limit+1 rows fetched down to one page; key is the keyset column of the sort.
func (u *JobUsecase) page(ctx context.Context, js []*entity.Job, limit int, cleanOnly bool, key func(*entity.Job) time.Time) (*Page[JobView], error) {
	next := ""
	if len(js) > limit {
		js = js[:limit]
		next = encodeCursor(key(js[limit-1]), js[limit-1].ID)
	}
	views, err := u.views(ctx, js, cleanOnly)
	if err != nil {
		return nil, err
	}
	return &Page[JobView]{Items: views, NextCursor: next}, nil
}

// encodeCursor is base64url("<RFC3339Nano>|<uuid>"); decodeCursor("") is the first page.
func encodeCursor(t time.Time, id uuid.UUID) string {
	return base64.RawURLEncoding.EncodeToString([]byte(t.UTC().Format(time.RFC3339Nano) + "|" + id.String()))
}

func decodeCursor(s string) (*repository.Cursor, error) {
	if s == "" {
		return nil, nil
	}
	bad := &ValidationError{Fields: map[string]string{"cursor": "invalid cursor"}}
	raw, err := base64.RawURLEncoding.DecodeString(s)
	if err != nil {
		return nil, bad
	}
	ts, idStr, ok := strings.Cut(string(raw), "|")
	at, errT := time.Parse(time.RFC3339Nano, ts)
	id, errI := uuid.Parse(idStr)
	if !ok || errT != nil || errI != nil {
		return nil, bad
	}
	return &repository.Cursor{At: at, ID: id}, nil
}
