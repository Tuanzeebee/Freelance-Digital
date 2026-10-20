package usecase

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
)

// Client-side triage of proposals (spec 2026-10-20-dot1 D4), the client's job stats (D2) and the
// access-log action filter (D10).

// applied opens a public job for c and has a fresh freelancer apply to it.
func (e *env) applied(p *ProposalUsecase, c Viewer) (jobID uuid.UUID, f Viewer, prop *entity.Proposal) {
	e.t.Helper()
	jobID, f = e.open(c, validInput(tagOf())), freelancerViewer()
	prop, err := p.Submit(context.Background(), f, jobID, goodProposal())
	if err != nil {
		e.t.Fatalf("Submit: %v", err)
	}
	return jobID, f, prop
}

func TestSetClientStatus_NewToShortlisted_Saved(t *testing.T) {
	e, p := newProposalEnv(t)
	c := clientViewer()
	job, _, prop := e.applied(p, c)
	if prop.ClientStatus != "new" {
		t.Fatalf("fresh proposal client_status = %q, want new", prop.ClientStatus)
	}
	got, err := p.SetClientStatus(context.Background(), c, job, prop.ID, "shortlisted")
	if err != nil {
		t.Fatal(err)
	}
	if got.ClientStatus != "shortlisted" || got.ClientStatusAt == nil {
		t.Fatalf("proposal = %+v, want shortlisted with a time", got)
	}
	ps, err := p.ListForJob(context.Background(), c, job)
	if err != nil || len(ps) != 1 || ps[0].ClientStatus != "shortlisted" {
		t.Fatalf("ListForJob = %+v, %v", ps, err)
	}
	if rows := e.outbox(job, "job.proposal_rejected"); len(rows) != 0 {
		t.Fatalf("rejected events = %d, want 0", len(rows))
	}
}

func TestSetClientStatus_ShortlistedToViewed_Unshortlists(t *testing.T) {
	e, p := newProposalEnv(t)
	ctx, c := context.Background(), clientViewer()
	job, _, prop := e.applied(p, c)
	for _, s := range []string{"viewed", "shortlisted", "viewed"} {
		got, err := p.SetClientStatus(ctx, c, job, prop.ID, s)
		if err != nil || got.ClientStatus != s {
			t.Fatalf("SetClientStatus(%s) = %+v, %v", s, got, err)
		}
	}
}

func TestSetClientStatus_Reject_EnqueuesRejected(t *testing.T) {
	e, p := newProposalEnv(t)
	c := clientViewer()
	job, f, prop := e.applied(p, c)
	if _, err := p.SetClientStatus(context.Background(), c, job, prop.ID, "rejected"); err != nil {
		t.Fatal(err)
	}
	rows := e.outbox(job, "job.proposal_rejected")
	if len(rows) != 1 {
		t.Fatalf("rejected events = %d, want 1", len(rows))
	}
	wantEnvelope(t, rows[0])
	wantKeys(t, rows[0], "event_id", "schema_version", "job_id", "job_title", "client_id", "proposal_id", "freelancer_id", "occurred_at")
	if rows[0].Fields["freelancer_id"] != f.AccountID.String() || rows[0].Fields["proposal_id"] != prop.ID.String() ||
		rows[0].Fields["client_id"] != c.AccountID.String() {
		t.Fatalf("payload = %s", rows[0].Raw)
	}
}

func TestSetClientStatus_FromRejected_InvalidState(t *testing.T) {
	e, p := newProposalEnv(t)
	ctx, c := context.Background(), clientViewer()
	job, _, prop := e.applied(p, c)
	if _, err := p.SetClientStatus(ctx, c, job, prop.ID, "rejected"); err != nil {
		t.Fatal(err)
	}
	for _, s := range []string{"shortlisted", "viewed"} {
		if _, err := p.SetClientStatus(ctx, c, job, prop.ID, s); !errors.Is(err, ErrInvalidState) {
			t.Fatalf("rejected → %s err = %v, want ErrInvalidState", s, err)
		}
	}
	if got, err := p.SetClientStatus(ctx, c, job, prop.ID, "rejected"); err != nil || got.ClientStatus != "rejected" {
		t.Fatalf("rejected → rejected = %+v, %v; want a no-op", got, err)
	}
	if rows := e.outbox(job, "job.proposal_rejected"); len(rows) != 1 {
		t.Fatalf("rejected events = %d, want exactly 1", len(rows))
	}
}

func TestSetClientStatus_NotOwner_NotFound(t *testing.T) {
	e, p := newProposalEnv(t)
	c := clientViewer()
	job, _, prop := e.applied(p, c)
	if _, err := p.SetClientStatus(context.Background(), clientViewer(), job, prop.ID, "shortlisted"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("err = %v, want ErrNotFound", err)
	}
}

func TestSetClientStatus_ProposalOfOtherJob_NotFound(t *testing.T) {
	e, p := newProposalEnv(t)
	c := clientViewer()
	_, _, prop := e.applied(p, c)
	other := e.open(c, validInput(tagOf()))
	if _, err := p.SetClientStatus(context.Background(), c, other, prop.ID, "shortlisted"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("err = %v, want ErrNotFound", err)
	}
}

func TestSetClientStatus_ClosedJob_InvalidState(t *testing.T) {
	e, p := newProposalEnv(t)
	ctx, c := context.Background(), clientViewer()
	job, _, prop := e.applied(p, c)
	if _, err := e.jobs.Close(ctx, c, job, "filled"); err != nil {
		t.Fatal(err)
	}
	if _, err := p.SetClientStatus(ctx, c, job, prop.ID, "shortlisted"); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("err = %v, want ErrInvalidState", err)
	}
}

func TestSetClientStatus_Withdrawn_InvalidState(t *testing.T) {
	e, p := newProposalEnv(t)
	ctx, c := context.Background(), clientViewer()
	job, f, prop := e.applied(p, c)
	if _, err := p.Withdraw(ctx, f, prop.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := p.SetClientStatus(ctx, c, job, prop.ID, "shortlisted"); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("err = %v, want ErrInvalidState", err)
	}
}

func TestSetClientStatus_BadStatus_Validation(t *testing.T) {
	e, p := newProposalEnv(t)
	c := clientViewer()
	job, _, prop := e.applied(p, c)
	for _, s := range []string{"new", "hired", ""} {
		var ve *ValidationError
		if _, err := p.SetClientStatus(context.Background(), c, job, prop.ID, s); !errors.As(err, &ve) || ve.Fields["status"] == "" {
			t.Fatalf("status %q err = %v, want ValidationError on status", s, err)
		}
	}
}

func TestStats_CountsOnlyOwnLiveJobs(t *testing.T) {
	e, p := newProposalEnv(t)
	ctx, c := context.Background(), clientViewer()
	e.draft(c, validInput(tagOf()))
	open1, _, _ := e.applied(p, c)
	if _, err := p.Submit(ctx, freelancerViewer(), open1, goodProposal()); err != nil {
		t.Fatal(err)
	}
	e.open(c, ndaInput(tagOf()))
	closed, _, _ := e.applied(p, c)
	if _, err := e.jobs.Close(ctx, c, closed, "filled"); err != nil {
		t.Fatal(err)
	}
	gone := e.draft(c, validInput(tagOf()))
	if err := e.jobs.Delete(ctx, c, gone); err != nil {
		t.Fatal(err)
	}
	e.draft(clientViewer(), validInput(tagOf())) // someone else's job
	got, err := e.jobs.Stats(ctx, c)
	if err != nil {
		t.Fatal(err)
	}
	want := entity.JobStats{Draft: 1, Open: 2, Closed: 1, NewApplicants: 2, NDAOpen: 1}
	if *got != want {
		t.Fatalf("Stats = %+v, want %+v", *got, want)
	}
	if _, err := e.jobs.Stats(ctx, freelancerViewer()); !errors.Is(err, ErrForbidden) {
		t.Fatalf("freelancer Stats err = %v, want ErrForbidden", err)
	}
}

func TestStats_PendingInvitations_InvitedAndViewedOnOpenJobs(t *testing.T) {
	e := newEnv(t)
	ctx, c := context.Background(), clientViewer()
	open := e.open(c, validInput(tagOf()))
	closed := e.open(c, validInput(tagOf()))
	if _, err := e.jobs.Close(ctx, c, closed, "filled"); err != nil {
		t.Fatal(err)
	}
	for _, r := range []struct {
		job    uuid.UUID
		status string
	}{{open, "invited"}, {open, "viewed"}, {open, "applied"}, {open, "declined"}, {closed, "invited"}} {
		if _, err := e.pool.Exec(ctx, `INSERT INTO job.invitations (id, job_id, freelancer_id, invited_by, status, created_at, updated_at)
			VALUES (gen_random_uuid(), $1, gen_random_uuid(), $2, $3, now(), now())`, r.job, c.AccountID, r.status); err != nil {
			t.Fatal(err)
		}
	}
	got, err := e.jobs.Stats(ctx, c)
	if err != nil {
		t.Fatal(err)
	}
	if got.PendingInvitations != 2 {
		t.Fatalf("pending_invitations = %d, want 2", got.PendingInvitations)
	}
}

func TestAccessLog_FilterByAction(t *testing.T) {
	e := newEnv(t)
	ctx, c := context.Background(), clientViewer()
	job := e.open(c, ndaInput(tagOf()))
	now := time.Now().UTC()
	for i, action := range []string{"view_details", "view_details", "download_nda"} {
		if _, err := e.pool.Exec(ctx, `INSERT INTO job.access_log (id, job_id, account_id, action, at)
			VALUES (gen_random_uuid(), $1, gen_random_uuid(), $2, $3)`, job, action, now.Add(time.Duration(i)*time.Second)); err != nil {
			t.Fatal(err)
		}
	}
	all, err := e.jobs.AccessLog(ctx, c, job, "", "")
	if err != nil || len(all.Items) != 3 {
		t.Fatalf("all = %+v, %v; want 3", all, err)
	}
	nda, err := e.jobs.AccessLog(ctx, c, job, "", "download_nda")
	if err != nil || len(nda.Items) != 1 || nda.Items[0].Action != "download_nda" {
		t.Fatalf("download_nda = %+v, %v; want 1", nda, err)
	}
	var ve *ValidationError
	if _, err := e.jobs.AccessLog(ctx, c, job, "", "x"); !errors.As(err, &ve) || ve.Fields["action"] == "" {
		t.Fatalf("action x err = %v, want ValidationError on action", err)
	}
}
