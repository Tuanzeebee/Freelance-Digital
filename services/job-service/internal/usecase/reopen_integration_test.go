package usecase

import (
	"context"
	"errors"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
)

// Reopening a job after its contract was terminated (plan 2026-10-22-dot3-phan-b, Q7-Q11).

// reopenedKeys are the keys of every job.reopened payload.
var reopenedKeys = []string{"event_id", "schema_version", "job_id", "job_title", "client_id", "changed_fields", "important",
	"applicant_ids", "occurred_at"}

// dayFromNow is the date n days after today in Vietnam, as the deadline of a job.
func dayFromNow(n int) string { return time.Now().In(vnLoc).AddDate(0, 0, n).Format(time.DateOnly) }

// terminatedJob opens a job from in with three applicants: f is hired and then terminates the contract,
// live still applies, gone was rejected before the hire. On an nda job each signs the NDA first.
func (e *contractEnv) terminatedJob(in JobInput) (c, f, live, gone Viewer, jobID uuid.UUID, cv *ContractView) {
	e.t.Helper()
	ctx := context.Background()
	c = clientViewer()
	jobID = e.open(c, in)
	apply := func() (Viewer, uuid.UUID) {
		v := freelancerViewer()
		if in.Visibility == visNDA {
			v = e.signed(jobID)
		}
		p, err := e.props.Submit(ctx, v, jobID, goodProposal())
		if err != nil {
			e.t.Fatalf("Submit: %v", err)
		}
		return v, p.ID
	}
	f, pf := apply()
	live, _ = apply()
	gone, pg := apply()
	if _, err := e.props.SetClientStatus(ctx, c, jobID, pg, "rejected"); err != nil {
		e.t.Fatal(err)
	}
	cv = e.create(c, jobID, pf)
	if _, err := e.cons.SetParty(ctx, c, cv.Contract.ID, clientParty); err != nil {
		e.t.Fatal(err)
	}
	if _, err := e.cons.Send(ctx, c, cv.Contract.ID); err != nil {
		e.t.Fatal(err)
	}
	cv, err := e.cons.SetParty(ctx, f, cv.Contract.ID, freelancerParty)
	if err != nil {
		e.t.Fatal(err)
	}
	if _, err := e.sign(c, cv); err != nil {
		e.t.Fatal(err)
	}
	if _, err := e.sign(f, cv); err != nil {
		e.t.Fatal(err)
	}
	cv = e.terminate(f, cv.Contract.ID, "personal")
	return c, f, live, gone, jobID, cv
}

func (e *contractEnv) reopenings(jobID uuid.UUID) int {
	e.t.Helper()
	var n int
	if err := e.pool.QueryRow(context.Background(), `SELECT count(*) FROM job.job_reopenings WHERE job_id = $1`, jobID).Scan(&n); err != nil {
		e.t.Fatal(err)
	}
	return n
}

func TestJobReopen_AfterTermination_OpenAndApplicantsTold(t *testing.T) {
	e := newContractEnv(t)
	ctx := context.Background()
	c, _, live, _, jobID, cv := e.terminatedJob(validInput(tagOf()))
	deadline := e.stored(jobID).Deadline
	j, err := e.jobs.Reopen(ctx, c, jobID, deadline)
	if err != nil || j.Status != statusOpen || j.CloseReason != "" || j.ClosedAt != nil || j.Deadline != deadline {
		t.Fatalf("Reopen: %+v, %v", j, err)
	}
	if s := e.stored(jobID); s.Status != statusOpen || s.CloseReason != "" || s.ClosedAt != nil {
		t.Fatalf("stored job: %s / %q / %v", s.Status, s.CloseReason, s.ClosedAt)
	}
	var contractID uuid.UUID
	var before, after string
	if err := e.pool.QueryRow(ctx, `SELECT contract_id, coalesce(deadline_before::text, ''), deadline_after::text
		FROM job.job_reopenings WHERE job_id = $1`, jobID).Scan(&contractID, &before, &after); err != nil ||
		contractID != cv.Contract.ID || before != deadline || after != deadline {
		t.Fatalf("reopening row: %v %s %s, %v", contractID, before, after, err)
	}
	rows := e.outbox(jobID, TopicJobReopened)
	if len(rows) != 1 {
		t.Fatalf("job.reopened events = %d, want 1", len(rows))
	}
	wantEnvelope(t, rows[0])
	wantKeys(t, rows[0], reopenedKeys...)
	if got := uuidList(t, rows[0], "applicant_ids"); !slices.Equal(got, sortedStrings(live.AccountID)) {
		t.Fatalf("applicant_ids = %v, want only the live applicant (not the rejected one, not the former contractor)", got)
	}
	if rows[0].Fields["important"] != false || len(anyStrings(rows[0].Fields["changed_fields"])) != 0 {
		t.Fatalf("payload = %s", rows[0].Raw)
	}
	if strings.Contains(rows[0].Raw, deadline) {
		t.Fatalf("the event carries the deadline: %s", rows[0].Raw)
	}
}

func TestJobReopen_NewDeadline_RevisionAndReconfirm_NoJobUpdated(t *testing.T) {
	e := newContractEnv(t)
	ctx := context.Background()
	c, _, _, _, jobID, _ := e.terminatedJob(validInput(tagOf()))
	old, next := e.stored(jobID).Deadline, dayFromNow(45)
	if _, err := e.jobs.Reopen(ctx, c, jobID, next); err != nil {
		t.Fatal(err)
	}
	rs := e.revisions(c, jobID)
	if len(rs) != 1 || rs[0].Revision != 1 || !rs[0].Important || len(rs[0].Changed) != 1 || rs[0].Changed["deadline"] != [2]any{old, next} {
		t.Fatalf("revisions = %+v", rs)
	}
	ps, err := e.props.ListForJob(ctx, c, jobID)
	if err != nil {
		t.Fatal(err)
	}
	flagged := 0
	for _, p := range ps {
		live := p.Status == proposalSubmitted && p.ClientStatus != clientRejected
		if got := p.ReconfirmRevision != nil && *p.ReconfirmRevision == 1; got != live {
			t.Fatalf("proposal %s (%s/%s) reconfirm = %v", p.ID, p.Status, p.ClientStatus, p.ReconfirmRevision)
		}
		if live {
			flagged++
		}
	}
	if flagged != 1 {
		t.Fatalf("%d proposals asked to reconfirm, want 1", flagged)
	}
	if n := len(e.outbox(jobID, TopicJobUpdated)); n != 0 {
		t.Fatalf("reopening also sent job.updated (%d)", n)
	}
	rows := e.outbox(jobID, TopicJobReopened)
	if len(rows) != 1 {
		t.Fatalf("job.reopened events = %d", len(rows))
	}
	wantKeys(t, rows[0], append([]string{"revision"}, reopenedKeys...)...)
	f := rows[0].Fields
	if f["revision"] != float64(1) || f["important"] != true || !slices.Equal(anyStrings(f["changed_fields"]), []string{"deadline"}) {
		t.Fatalf("payload = %s", rows[0].Raw)
	}
	if strings.Contains(rows[0].Raw, next) || strings.Contains(rows[0].Raw, old) {
		t.Fatalf("the event carries a deadline: %s", rows[0].Raw)
	}
}

func TestJobReopen_SameDeadline_NoRevision(t *testing.T) {
	e := newContractEnv(t)
	ctx := context.Background()
	c, _, _, _, jobID, _ := e.terminatedJob(validInput(tagOf()))
	if _, err := e.jobs.Reopen(ctx, c, jobID, e.stored(jobID).Deadline); err != nil {
		t.Fatal(err)
	}
	if rs := e.revisions(c, jobID); len(rs) != 0 {
		t.Fatalf("revisions = %+v, want none", rs)
	}
	ps, err := e.props.ListForJob(ctx, c, jobID)
	if err != nil {
		t.Fatal(err)
	}
	for _, p := range ps {
		if p.ReconfirmRevision != nil {
			t.Fatalf("proposal %s asked to reconfirm", p.ID)
		}
	}
}

func TestJobReopen_NotAfterTermination_InvalidState(t *testing.T) {
	e := newContractEnv(t)
	ctx := context.Background()
	refused := func(name string, c Viewer, jobID uuid.UUID) {
		t.Helper()
		before := e.stored(jobID)
		if _, err := e.jobs.Reopen(ctx, c, jobID, dayFromNow(40)); !errors.Is(err, ErrInvalidState) {
			t.Fatalf("%s: %v, want ErrInvalidState", name, err)
		}
		if s := e.stored(jobID); s.Status != before.Status || s.Deadline != before.Deadline || e.reopenings(jobID) != 0 {
			t.Fatalf("%s: the refused reopening changed the job", name)
		}
	}
	// closed by its client
	c := clientViewer()
	closed := e.open(c, validInput(tagOf()))
	if _, err := e.jobs.Close(ctx, c, closed, "Đã tìm được người"); err != nil {
		t.Fatal(err)
	}
	refused("closed by the client", c, closed)
	// closed as hired, the contract still signed
	hc, _, hiredJob, _ := e.hired(validInput(tagOf()))
	refused("signed contract", hc, hiredJob)
	// closed as hired, the latest contract cancelled (a signed contract cancelled before Đợt 3)
	cc, _, oldJob, cv := e.hired(validInput(tagOf()))
	if _, err := e.pool.Exec(ctx, `UPDATE job.contracts SET status = 'cancelled' WHERE id = $1`, cv.Contract.ID); err != nil {
		t.Fatal(err)
	}
	refused("cancelled contract", cc, oldJob)
	// a draft that was never published
	dc := clientViewer()
	refused("draft", dc, e.draft(dc, validInput(tagOf())))
}

func TestJobReopen_BadDeadline_400(t *testing.T) {
	e := newContractEnv(t)
	ctx := context.Background()
	c, _, _, _, jobID, _ := e.terminatedJob(validInput(tagOf()))
	for _, bad := range []string{"", dayFromNow(0), dayFromNow(-3), dayFromNow(400), "2030-13-01", "soon"} {
		var ve *ValidationError
		if _, err := e.jobs.Reopen(ctx, c, jobID, bad); !errors.As(err, &ve) || ve.Fields["deadline"] == "" {
			t.Fatalf("deadline %q: %v, want a deadline field error", bad, err)
		}
	}
	if s := e.stored(jobID); s.Status != statusClosed || e.reopenings(jobID) != 0 || len(e.outbox(jobID, TopicJobReopened)) != 0 {
		t.Fatal("a refused reopening wrote something")
	}
}

func TestJobReopen_NotOwner_NotFound(t *testing.T) {
	e := newContractEnv(t)
	ctx := context.Background()
	_, f, _, _, jobID, _ := e.terminatedJob(validInput(tagOf()))
	if _, err := e.jobs.Reopen(ctx, clientViewer(), jobID, dayFromNow(40)); !errors.Is(err, ErrNotFound) {
		t.Fatalf("another client: %v, want ErrNotFound", err)
	}
	if _, err := e.jobs.Reopen(ctx, f, jobID, dayFromNow(40)); !errors.Is(err, ErrForbidden) {
		t.Fatalf("the freelancer: %v, want ErrForbidden", err)
	}
	if _, err := e.jobs.Reopen(ctx, clientViewer(), uuid.New(), dayFromNow(40)); !errors.Is(err, ErrNotFound) {
		t.Fatalf("no such job: %v, want ErrNotFound", err)
	}
}

func TestJobReopen_Twice_NoSecondEvent(t *testing.T) {
	e := newContractEnv(t)
	ctx := context.Background()
	c, _, _, _, jobID, _ := e.terminatedJob(validInput(tagOf()))
	first := dayFromNow(45)
	if _, err := e.jobs.Reopen(ctx, c, jobID, first); err != nil {
		t.Fatal(err)
	}
	j, err := e.jobs.Reopen(ctx, c, jobID, dayFromNow(60))
	if err != nil || j.Status != statusOpen || j.Deadline != first {
		t.Fatalf("second reopen: %+v, %v, want the open job unchanged", j, err)
	}
	if e.reopenings(jobID) != 1 || len(e.outbox(jobID, TopicJobReopened)) != 1 || len(e.revisions(c, jobID)) != 1 {
		t.Fatal("the second reopen wrote something")
	}
}

func TestReadAccess_TerminatedFreelancer_NDAJobReopened_Summary(t *testing.T) {
	e := newContractEnv(t)
	ctx := context.Background()
	c, f, live, _, jobID, cv := e.terminatedJob(ndaInput(tagOf()))
	// closed: the former contractor no longer reads the job, only the contract
	if _, err := e.jobs.Get(ctx, &f, jobID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("former contractor on the closed job: %v, want ErrNotFound", err)
	}
	if _, err := e.cons.Get(ctx, &f, cv.Contract.ID); err != nil {
		t.Fatalf("former contractor reads the contract: %v", err)
	}
	if _, err := e.jobs.Reopen(ctx, c, jobID, e.stored(jobID).Deadline); err != nil {
		t.Fatal(err)
	}
	got, err := e.jobs.Get(ctx, &f, jobID)
	if err != nil || got.Access != viewSummary || got.Job.Description != "" {
		t.Fatalf("former contractor on the reopened nda job: %+v, %v, want the summary", got, err)
	}
	full, err := e.jobs.Get(ctx, &live, jobID)
	if err != nil || full.Access != viewFull || full.Job.Description == "" {
		t.Fatalf("an applicant who signed the NDA: %+v, %v, want full", full, err)
	}
}

func TestJobReopen_ThenHireAgain_NewContract(t *testing.T) {
	e := newContractEnv(t)
	ctx := context.Background()
	c, _, live, _, jobID, _ := e.terminatedJob(validInput(tagOf()))
	if _, err := e.jobs.Reopen(ctx, c, jobID, e.stored(jobID).Deadline); err != nil {
		t.Fatal(err)
	}
	ps, err := e.props.ListForJob(ctx, c, jobID)
	if err != nil {
		t.Fatal(err)
	}
	i := slices.IndexFunc(ps, func(p entity.Proposal) bool { return p.FreelancerID == live.AccountID })
	if i < 0 {
		t.Fatal("no proposal of the live applicant")
	}
	cv, err := e.cons.Create(ctx, c, jobID, ps[i].ID, nil)
	if err != nil || cv.Contract.Status != contractDraft || cv.Contract.FreelancerID != live.AccountID {
		t.Fatalf("new contract: %+v, %v", cv, err)
	}
}

func TestInvite_FormerContractor_Skipped(t *testing.T) {
	e := newContractEnv(t)
	ctx := context.Background()
	c, f, _, _, jobID, _ := e.terminatedJob(validInput(tagOf()))
	if _, err := e.jobs.Reopen(ctx, c, jobID, e.stored(jobID).Deadline); err != nil {
		t.Fatal(err)
	}
	other := freelancerViewer()
	got, err := NewInvitationUsecase(e.cons.store).Invite(ctx, c, jobID, []uuid.UUID{f.AccountID, other.AccountID}, "")
	if err != nil {
		t.Fatal(err)
	}
	if len(got.Invited) != 1 || got.Invited[0].FreelancerID != other.AccountID ||
		len(got.Skipped) != 1 || got.Skipped[0] != (SkippedInvite{f.AccountID, "former_contractor"}) {
		t.Fatalf("invite = %+v", got)
	}
}

// Review fix: a job the owner closes again with the free-text reason "hired" is not a hire; one
// terminated contract reopens its job once.
func TestJobReopen_ClosedAgainByOwnerAsHired_InvalidState(t *testing.T) {
	e := newContractEnv(t)
	ctx := context.Background()
	c, _, _, _, jobID, _ := e.terminatedJob(validInput(tagOf()))
	if _, err := e.jobs.Reopen(ctx, c, jobID, e.stored(jobID).Deadline); err != nil {
		t.Fatal(err)
	}
	if _, err := e.jobs.Close(ctx, c, jobID, closeReasonHired); err != nil {
		t.Fatal(err)
	}
	if _, err := e.jobs.Reopen(ctx, c, jobID, dayFromNow(50)); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("reopen a job closed by its owner with reason hired: %v, want ErrInvalidState", err)
	}
	if e.reopenings(jobID) != 1 {
		t.Fatal("a second reopening was recorded")
	}
}

// Review fix: the former contractor cannot sign the reopened job's NDA again (the gate would never
// open); they are told why instead.
func TestAcceptNDA_FormerContractor_TerminatedOnJob(t *testing.T) {
	e := newContractEnv(t)
	ctx := context.Background()
	c, f, _, _, jobID, _ := e.terminatedJob(ndaInput(tagOf()))
	if _, err := e.jobs.Reopen(ctx, c, jobID, e.stored(jobID).Deadline); err != nil {
		t.Fatal(err)
	}
	if _, err := e.jobs.AcceptNDA(ctx, f, jobID, e.ndaHashOf(jobID), "ua"); !errors.Is(err, ErrTerminatedOnJob) {
		t.Fatalf("former contractor signs the NDA again: %v, want ErrTerminatedOnJob", err)
	}
}
