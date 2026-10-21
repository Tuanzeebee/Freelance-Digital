package usecase

import (
	"context"
	"errors"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/repository"
)

// Invitations to apply (spec 2026-10-20-dot1 D7): owner only, open job, 20 per call, 20 per job per
// 24 hours and 50 per job in all, a whole batch refused when it would cross a limit, and one
// job.invitation_created event per call naming only the freelancers really invited.

func newInvitationEnv(t *testing.T) (*env, *InvitationUsecase, *ProposalUsecase) {
	e := newEnv(t)
	store := repository.NewStore(e.pool)
	return e, NewInvitationUsecase(store), NewProposalUsecase(store)
}

// seedInvitations writes n invitations to the job directly, created at the given time.
func (e *env) seedInvitations(jobID, by uuid.UUID, n int, at time.Time) {
	e.t.Helper()
	if _, err := e.pool.Exec(context.Background(), `INSERT INTO job.invitations (id, job_id, freelancer_id, invited_by, status, created_at, updated_at)
		SELECT gen_random_uuid(), $1, gen_random_uuid(), $2, 'invited', $3, $3 FROM generate_series(1, $4)`, jobID, by, at, n); err != nil {
		e.t.Fatalf("seed invitations: %v", err)
	}
}

func (e *env) invitationCount(jobID uuid.UUID) int {
	e.t.Helper()
	var n int
	if err := e.pool.QueryRow(context.Background(), `SELECT count(*) FROM job.invitations WHERE job_id = $1`, jobID).Scan(&n); err != nil {
		e.t.Fatal(err)
	}
	return n
}

func (e *env) invitationStatus(jobID, freelancer uuid.UUID) string {
	e.t.Helper()
	var s string
	if err := e.pool.QueryRow(context.Background(), `SELECT status FROM job.invitations WHERE job_id = $1 AND freelancer_id = $2`,
		jobID, freelancer).Scan(&s); err != nil {
		e.t.Fatalf("invitation status: %v", err)
	}
	return s
}

func TestInvite_TwoFreelancers_CreatedAndOneEvent(t *testing.T) {
	e, inv, _ := newInvitationEnv(t)
	c, a, b := clientViewer(), uuid.New(), uuid.New()
	job := e.open(c, validInput(tagOf()))
	got, err := inv.Invite(context.Background(), c, job, []uuid.UUID{a, b, a}, "  Chào bạn, mời bạn xem job này.  ")
	if err != nil {
		t.Fatal(err)
	}
	if len(got.Invited) != 2 || len(got.Skipped) != 0 {
		t.Fatalf("result = %+v, want 2 invited (the duplicate id folded), 0 skipped", got)
	}
	for _, i := range got.Invited {
		if i.Status != "invited" || i.JobID != job || i.Message != "Chào bạn, mời bạn xem job này." || i.CreatedAt.IsZero() {
			t.Fatalf("invitation = %+v", i)
		}
	}
	rows := e.outbox(job, "job.invitation_created")
	if len(rows) != 1 {
		t.Fatalf("events = %d, want 1", len(rows))
	}
	wantEnvelope(t, rows[0])
	wantKeys(t, rows[0], "event_id", "schema_version", "job_id", "job_title", "client_id", "freelancer_ids", "occurred_at")
	if got, want := uuidList(t, rows[0], "freelancer_ids"), sortedStrings(a, b); strings.Join(got, ",") != strings.Join(want, ",") {
		t.Fatalf("freelancer_ids = %v, want %v", got, want)
	}
	if strings.Contains(rows[0].Raw, "mời bạn") {
		t.Fatalf("payload carries the message: %s", rows[0].Raw)
	}
}

func TestInvite_SkipsInvitedAppliedAndSelf(t *testing.T) {
	e, inv, p := newInvitationEnv(t)
	ctx, c, a, f := context.Background(), clientViewer(), uuid.New(), freelancerViewer()
	job := e.open(c, validInput(tagOf()))
	if _, err := inv.Invite(ctx, c, job, []uuid.UUID{a}, ""); err != nil {
		t.Fatal(err)
	}
	if _, err := p.Submit(ctx, f, job, goodProposal()); err != nil {
		t.Fatal(err)
	}
	got, err := inv.Invite(ctx, c, job, []uuid.UUID{a, f.AccountID, c.AccountID}, "")
	if err != nil {
		t.Fatal(err)
	}
	reasons := map[uuid.UUID]string{}
	for _, s := range got.Skipped {
		reasons[s.FreelancerID] = s.Reason
	}
	if len(got.Invited) != 0 || reasons[a] != "already_invited" || reasons[f.AccountID] != "already_applied" || reasons[c.AccountID] != "own_account" {
		t.Fatalf("result = %+v", got)
	}
	if rows := e.outbox(job, "job.invitation_created"); len(rows) != 1 {
		t.Fatalf("events = %d, want only the first call's", len(rows))
	}
}

func TestInvite_BatchCrossesDailyLimit_NothingWritten(t *testing.T) {
	e, inv, _ := newInvitationEnv(t)
	c := clientViewer()
	job := e.open(c, validInput(tagOf()))
	e.seedInvitations(job, c.AccountID, 19, time.Now().Add(-time.Hour))
	_, err := inv.Invite(context.Background(), c, job, []uuid.UUID{uuid.New(), uuid.New()}, "")
	var le *InvitationLimitError
	if !errors.As(err, &le) || le.DailyLeft != 1 || le.TotalLeft != 31 {
		t.Fatalf("err = %v (%+v), want InvitationLimitError{DailyLeft:1, TotalLeft:31}", err, le)
	}
	if n := e.invitationCount(job); n != 19 {
		t.Fatalf("invitations = %d, want 19 (nothing written)", n)
	}
	if rows := e.outbox(job, "job.invitation_created"); len(rows) != 0 {
		t.Fatalf("events = %d, want 0", len(rows))
	}
}

func TestInvite_TotalLimit50(t *testing.T) {
	e, inv, _ := newInvitationEnv(t)
	c := clientViewer()
	job := e.open(c, validInput(tagOf()))
	e.seedInvitations(job, c.AccountID, 50, time.Now().Add(-48*time.Hour))
	_, err := inv.Invite(context.Background(), c, job, []uuid.UUID{uuid.New()}, "")
	var le *InvitationLimitError
	if !errors.As(err, &le) || le.DailyLeft != 20 || le.TotalLeft != 0 {
		t.Fatalf("err = %v (%+v), want InvitationLimitError{DailyLeft:20, TotalLeft:0}", err, le)
	}
}

func TestInvite_ParallelBatches_NeverExceedTotal(t *testing.T) {
	e, inv, _ := newInvitationEnv(t)
	c := clientViewer()
	job := e.open(c, validInput(tagOf()))
	e.seedInvitations(job, c.AccountID, 45, time.Now().Add(-48*time.Hour))
	var wg sync.WaitGroup
	errs := make([]error, 2)
	for i := range errs {
		wg.Add(1)
		go func() {
			defer wg.Done()
			ids := []uuid.UUID{uuid.New(), uuid.New(), uuid.New(), uuid.New(), uuid.New()}
			_, errs[i] = inv.Invite(context.Background(), c, job, ids, "")
		}()
	}
	wg.Wait()
	failed := 0
	for _, err := range errs {
		var le *InvitationLimitError
		switch {
		case errors.As(err, &le):
			failed++
		case err != nil:
			t.Fatalf("unexpected err %v", err)
		}
	}
	if n := e.invitationCount(job); n != 50 || failed != 1 {
		t.Fatalf("invitations = %d, failed = %d; want 50 and exactly one refused batch", n, failed)
	}
}

func TestInvite_MessageWithPhone_Validation(t *testing.T) {
	e, inv, _ := newInvitationEnv(t)
	c := clientViewer()
	job := e.open(c, validInput(tagOf()))
	for _, msg := range []string{"gọi 0912345678 nhé", strings.Repeat("a", 501), "xin\x00chào"} {
		var ve *ValidationError
		if _, err := inv.Invite(context.Background(), c, job, []uuid.UUID{uuid.New()}, msg); !errors.As(err, &ve) || ve.Fields["message"] == "" {
			t.Fatalf("message %.20q err = %v, want ValidationError on message", msg, err)
		}
	}
	if _, err := inv.Invite(context.Background(), c, job, []uuid.UUID{uuid.New()}, strings.Repeat("á", 500)); err != nil {
		t.Fatalf("500 characters err = %v, want ok", err)
	}
	if n := e.invitationCount(job); n != 1 {
		t.Fatalf("invitations = %d, want 1", n)
	}
}

func TestInvite_IDCount_Validation(t *testing.T) {
	e, inv, _ := newInvitationEnv(t)
	c := clientViewer()
	job := e.open(c, validInput(tagOf()))
	ids := make([]uuid.UUID, 21)
	for i := range ids {
		ids[i] = uuid.New()
	}
	for _, batch := range [][]uuid.UUID{nil, ids} {
		var ve *ValidationError
		if _, err := inv.Invite(context.Background(), c, job, batch, ""); !errors.As(err, &ve) || ve.Fields["freelancer_ids"] == "" {
			t.Fatalf("%d ids err = %v, want ValidationError on freelancer_ids", len(batch), err)
		}
	}
}

func TestInvite_NotOwnerDraftOrFreelancer_Refused(t *testing.T) {
	e, inv, _ := newInvitationEnv(t)
	ctx, c := context.Background(), clientViewer()
	job := e.open(c, validInput(tagOf()))
	draft := e.draft(c, validInput(tagOf()))
	one := []uuid.UUID{uuid.New()}
	if _, err := inv.Invite(ctx, clientViewer(), job, one, ""); !errors.Is(err, ErrNotFound) {
		t.Fatalf("not owner err = %v, want ErrNotFound", err)
	}
	if _, err := inv.Invite(ctx, c, draft, one, ""); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("draft err = %v, want ErrInvalidState", err)
	}
	if _, err := inv.Invite(ctx, freelancerViewer(), job, one, ""); !errors.Is(err, ErrForbidden) {
		t.Fatalf("freelancer err = %v, want ErrForbidden", err)
	}
	if _, err := inv.Invite(ctx, c, uuid.New(), one, ""); !errors.Is(err, ErrNotFound) {
		t.Fatalf("unknown job err = %v, want ErrNotFound", err)
	}
}

func TestGet_InvitedFreelancer_MarksViewed(t *testing.T) {
	e, inv, _ := newInvitationEnv(t)
	ctx, c, f := context.Background(), clientViewer(), freelancerViewer()
	job := e.open(c, validInput(tagOf()))
	if _, err := inv.Invite(ctx, c, job, []uuid.UUID{f.AccountID}, ""); err != nil {
		t.Fatal(err)
	}
	if _, err := e.jobs.Get(ctx, &c, job); err != nil {
		t.Fatal(err)
	}
	if s := e.invitationStatus(job, f.AccountID); s != "invited" {
		t.Fatalf("after the owner reads: %q, want invited", s)
	}
	if _, err := e.jobs.Get(ctx, &f, job); err != nil {
		t.Fatal(err)
	}
	if s := e.invitationStatus(job, f.AccountID); s != "viewed" {
		t.Fatalf("after the freelancer reads: %q, want viewed", s)
	}
}

func TestSubmit_Invited_MarksApplied(t *testing.T) {
	e, inv, p := newInvitationEnv(t)
	ctx, c := context.Background(), clientViewer()
	job := e.open(c, validInput(tagOf()))
	f1, f2 := freelancerViewer(), freelancerViewer()
	got, err := inv.Invite(ctx, c, job, []uuid.UUID{f1.AccountID, f2.AccountID}, "")
	if err != nil {
		t.Fatal(err)
	}
	var f2Inv uuid.UUID
	for _, i := range got.Invited {
		if i.FreelancerID == f2.AccountID {
			f2Inv = i.ID
		}
	}
	if _, err := inv.Decline(ctx, f2, f2Inv); err != nil {
		t.Fatal(err)
	}
	for _, f := range []Viewer{f1, f2} {
		if _, err := p.Submit(ctx, f, job, goodProposal()); err != nil {
			t.Fatal(err)
		}
		if s := e.invitationStatus(job, f.AccountID); s != "applied" {
			t.Fatalf("after submit: %q, want applied", s)
		}
	}
}

func TestDecline_Transitions(t *testing.T) {
	e, inv, p := newInvitationEnv(t)
	ctx, c := context.Background(), clientViewer()
	job := e.open(c, validInput(tagOf()))
	f, g := freelancerViewer(), freelancerViewer()
	got, err := inv.Invite(ctx, c, job, []uuid.UUID{f.AccountID, g.AccountID}, "")
	if err != nil {
		t.Fatal(err)
	}
	ids := map[uuid.UUID]uuid.UUID{}
	for _, i := range got.Invited {
		ids[i.FreelancerID] = i.ID
	}
	if _, err := e.jobs.Get(ctx, &f, job); err != nil { // invited → viewed
		t.Fatal(err)
	}
	if _, err := inv.Decline(ctx, g, ids[f.AccountID]); !errors.Is(err, ErrNotFound) {
		t.Fatalf("someone else's decline err = %v, want ErrNotFound", err)
	}
	for range 2 { // the second decline is a no-op
		d, err := inv.Decline(ctx, f, ids[f.AccountID])
		if err != nil || d.Status != "declined" {
			t.Fatalf("Decline = %+v, %v", d, err)
		}
	}
	if _, err := p.Submit(ctx, g, job, goodProposal()); err != nil {
		t.Fatal(err)
	}
	if _, err := inv.Decline(ctx, g, ids[g.AccountID]); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("decline applied err = %v, want ErrInvalidState", err)
	}
}

func TestInvitations_ForJobAndMine(t *testing.T) {
	e, inv, _ := newInvitationEnv(t)
	ctx, c, f := context.Background(), clientViewer(), freelancerViewer()
	older := e.open(c, validInput(tagOf()))
	newer := e.open(c, validInput(tagOf()))
	gone := e.open(c, validInput(tagOf()))
	for _, j := range []uuid.UUID{older, newer, gone} {
		if _, err := inv.Invite(ctx, c, j, []uuid.UUID{f.AccountID}, "hi"); err != nil {
			t.Fatal(err)
		}
	}
	if err := e.jobs.Delete(ctx, c, gone); err != nil {
		t.Fatal(err)
	}
	mine, err := inv.Mine(ctx, f)
	if err != nil {
		t.Fatal(err)
	}
	if len(mine) != 2 || mine[0].Invitation.JobID != newer || mine[1].Invitation.JobID != older ||
		mine[0].JobStatus != "open" || !strings.HasPrefix(mine[0].JobTitle, "Landing page design") {
		t.Fatalf("Mine = %+v, want newer then older, the deleted job hidden", mine)
	}
	if _, err := inv.Mine(ctx, clientViewer()); !errors.Is(err, ErrForbidden) {
		t.Fatalf("client Mine err = %v, want ErrForbidden", err)
	}
	list, err := inv.ForJob(ctx, c, newer)
	if err != nil || len(list) != 1 || list[0].FreelancerID != f.AccountID {
		t.Fatalf("ForJob = %+v, %v", list, err)
	}
	if _, err := inv.ForJob(ctx, clientViewer(), newer); !errors.Is(err, ErrNotFound) {
		t.Fatalf("ForJob by another client err = %v, want ErrNotFound", err)
	}
}
