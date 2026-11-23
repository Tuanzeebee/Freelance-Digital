package usecase

import (
	"context"
	"crypto/rand"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/repository"
)

// Job stats fixtures are written straight into the tables so every timestamp is exact.

func ts(s string) *time.Time {
	t, err := time.Parse(time.RFC3339, s)
	if err != nil {
		panic(err)
	}
	return &t
}

var tOct, tNov = ts("2026-10-10T03:00:00Z"), ts("2026-11-10T03:00:00Z")

func (e *env) exec(sql string, args ...any) {
	e.t.Helper()
	if _, err := e.pool.Exec(context.Background(), sql, args...); err != nil {
		e.t.Fatal(err)
	}
}

func (e *env) seedJob(client uuid.UUID, status string) uuid.UUID {
	e.t.Helper()
	id := uuid.New()
	e.exec(`INSERT INTO job.jobs (id, client_id, status, created_at, updated_at) VALUES ($1, $2, $3, now(), now())`,
		id, client, status)
	return id
}

func (e *env) seedProposal(job, freelancer uuid.UUID, status string, at *time.Time) uuid.UUID {
	e.t.Helper()
	id := uuid.New()
	e.exec(`INSERT INTO job.proposals (id, job_id, freelancer_id, price_vnd, days, cover_letter, status, created_at, updated_at)
		VALUES ($1, $2, $3, 1000000, 7, 'hi', $4, $5, $5)`, id, job, freelancer, status, at)
	return id
}

// seedContract inserts a contract with one milestone per amount, then moves it to status.
func (e *env) seedContract(job, proposal, client, freelancer uuid.UUID, status string, signed *time.Time, amounts ...int64) uuid.UUID {
	e.t.Helper()
	id := uuid.New()
	hash := make([]byte, 32)
	_, _ = rand.Read(hash)
	e.exec(`INSERT INTO job.contracts (id, job_id, proposal_id, client_id, freelancer_id, status, version, template,
		contract_hash, rights_kind, territory, portfolio, created_at, updated_at)
		VALUES ($1, $2, $3, $4, $5, 'draft', 1, 'design', $6, 'assignment', 'VN', 'none', now(), now())`,
		id, job, proposal, client, freelancer, hash)
	for i, a := range amounts {
		e.exec(`INSERT INTO job.contract_milestones (id, contract_id, seq, title, amount_vnd, due_date, review_days, max_revisions)
			VALUES ($1, $2, $3, 'M', $4, '2026-12-31', 3, 2)`, uuid.New(), id, i+1, a)
	}
	e.exec(`UPDATE job.contracts SET status = $2, signed_at = $3 WHERE id = $1`, id, status, signed)
	return id
}

// review delivers milestone seq (next version) and records a decision at the given time.
func (e *env) review(contract uuid.UUID, seq int, decision string, at *time.Time) {
	e.t.Helper()
	d := uuid.New()
	hash := make([]byte, 32)
	_, _ = rand.Read(hash)
	e.exec(`INSERT INTO job.deliveries (id, contract_id, milestone_seq, version, note, manifest_hash, account_id, at)
		VALUES ($1, $2, $3, (SELECT count(*) + 1 FROM job.deliveries WHERE contract_id = $2 AND milestone_seq = $3),
		'done', $4, $5, $6)`, d, contract, seq, hash, uuid.New(), at)
	reason, account := "", any(uuid.New())
	if decision == "revision_requested" {
		reason = "fix it"
	}
	if decision == "auto_accepted" {
		account = nil
	}
	e.exec(`INSERT INTO job.delivery_reviews (id, delivery_id, contract_id, decision, reason, account_id, at)
		VALUES ($1, $2, $3, $4, $5, $6, $7)`, uuid.New(), d, contract, decision, reason, account, at)
}

func (e *env) jobStats(account uuid.UUID, r StatsRange) *repository.DashboardStats {
	e.t.Helper()
	s, err := NewContractUsecase(repository.NewStore(e.pool)).Stats(context.Background(), Viewer{AccountID: account}, r)
	if err != nil {
		e.t.Fatal(err)
	}
	return s
}

func everything() StatsRange { return StatsRange{To: time.Now().Add(time.Hour), Limit: 10} }

// hire seeds a job of client, a proposal of freelancer and a contract between them.
func (e *env) hire(client, freelancer uuid.UUID, status string, signed *time.Time, amounts ...int64) uuid.UUID {
	job := e.seedJob(client, "open")
	return e.seedContract(job, e.seedProposal(job, freelancer, "submitted", tOct), client, freelancer, status, signed, amounts...)
}

func TestJobStats_AcceptedCounted_RevisionRequestedNot(t *testing.T) {
	e := newEnv(t)
	cl, fr := uuid.New(), uuid.New()
	c := e.hire(cl, fr, "signed", tOct, 1000000, 2000000)
	e.review(c, 1, "accepted", tNov)
	e.review(c, 2, "revision_requested", tNov)
	got := e.jobStats(fr, everything()).Freelancer
	if got.AcceptedValueVND != 1000000 || got.OpenValueVND != 2000000 || got.ContractsActive != 1 {
		t.Fatalf("%+v", got)
	}
	if cs := e.jobStats(cl, everything()).Client; cs.AcceptedValueVND != 1000000 || cs.ContractValueVND != 3000000 {
		t.Fatalf("client: %+v", cs)
	}
}

func TestJobStats_AutoAccepted_Counted(t *testing.T) {
	e := newEnv(t)
	fr := uuid.New()
	c := e.hire(uuid.New(), fr, "signed", tOct, 1500000)
	e.review(c, 1, "revision_requested", tOct)
	e.review(c, 1, "auto_accepted", tNov)
	if got := e.jobStats(fr, everything()).Freelancer; got.AcceptedValueVND != 1500000 || got.OpenValueVND != 0 {
		t.Fatalf("%+v", got)
	}
}

func TestJobStats_AcceptedDatedByReview_NotBySigning(t *testing.T) {
	e := newEnv(t)
	cl := uuid.New()
	c := e.hire(cl, uuid.New(), "signed", tOct, 1000000)
	e.review(c, 1, "accepted", tNov)
	oct := StatsRange{From: ts("2026-10-01T00:00:00+07:00"), To: *ts("2026-11-01T00:00:00+07:00")}
	if got := e.jobStats(cl, oct); got.Client.ContractValueVND != 1000000 || got.Client.AcceptedValueVND != 0 || len(got.Monthly) != 0 {
		t.Fatalf("october: %+v", got)
	}
	nov := StatsRange{From: ts("2026-11-01T00:00:00+07:00"), To: *ts("2026-12-01T00:00:00+07:00")}
	got := e.jobStats(cl, nov)
	if got.Client.ContractValueVND != 0 || got.Client.AcceptedValueVND != 1000000 ||
		len(got.Monthly) != 1 || got.Monthly[0] != (repository.MonthlyJob{Month: "2026-11", ClientAcceptedVND: 1000000}) {
		t.Fatalf("november: %+v", got)
	}
}

func TestJobStats_TerminatedContract_KeepsAcceptedMilestones(t *testing.T) {
	e := newEnv(t)
	fr := uuid.New()
	c := e.hire(uuid.New(), fr, "signed", tOct, 1000000, 2000000)
	e.review(c, 1, "accepted", tNov)
	e.exec(`UPDATE job.contracts SET status = 'terminated', closed_at = now() WHERE id = $1`, c)
	if got := e.jobStats(fr, everything()).Freelancer; got.AcceptedValueVND != 1000000 || got.OpenValueVND != 0 || got.ContractsActive != 0 {
		t.Fatalf("%+v", got)
	}
}

func TestJobStats_DeclinedOrCancelledContract_ProposalNotAccepted(t *testing.T) {
	e := newEnv(t)
	cl, fr := uuid.New(), uuid.New()
	for _, st := range []string{"declined", "cancelled", "sent"} {
		e.hire(cl, fr, st, nil, 1000000)
	}
	e.hire(cl, fr, "signed", tOct, 1000000)
	got := e.jobStats(fr, everything()).Freelancer
	if got.ProposalsSent != 4 || got.ProposalsAccepted != 1 {
		t.Fatalf("%+v", got)
	}
	if cs := e.jobStats(cl, everything()).Client; cs.ContractValueVND != 1000000 {
		t.Fatalf("unsigned contracts have no value: %+v", cs)
	}
}

func TestJobStats_WithdrawnProposal_CountsAsSent(t *testing.T) {
	e := newEnv(t)
	fr := uuid.New()
	e.seedProposal(e.seedJob(uuid.New(), "open"), fr, "withdrawn", tOct)
	e.seedProposal(e.seedJob(uuid.New(), "open"), fr, "submitted", tOct)
	if got := e.jobStats(fr, everything()).Freelancer; got.ProposalsSent != 2 || got.ProposalsAccepted != 0 {
		t.Fatalf("%+v", got)
	}
}

func TestJobStats_JobCounts_InProgressByContract(t *testing.T) {
	e := newEnv(t)
	cl := uuid.New()
	e.hire(cl, uuid.New(), "signed", tOct, 1000000) // open job with a signed contract → in progress
	e.seedJob(cl, "open")
	e.seedJob(cl, "open")
	e.seedJob(cl, "closed")
	e.seedJob(cl, "draft")
	got := e.jobStats(cl, everything()).Client
	if got.JobsInProgress != 1 || got.JobsOpen != 2 || got.JobsClosed != 1 {
		t.Fatalf("%+v", got)
	}
}

func TestJobStats_SoftDeletedJob_Excluded(t *testing.T) {
	e := newEnv(t)
	cl := uuid.New()
	j := e.seedJob(cl, "closed")
	e.exec(`UPDATE job.jobs SET deleted_at = now() WHERE id = $1`, j)
	if got := e.jobStats(cl, everything()).Client; got.JobsClosed != 0 {
		t.Fatalf("%+v", got)
	}
}

func TestJobStats_MonthBoundaryVN_LocalMonthAndRangeEnd(t *testing.T) {
	e := newEnv(t)
	fr := uuid.New()
	c := e.hire(uuid.New(), fr, "signed", tOct, 1000000, 2000000)
	e.review(c, 1, "accepted", ts("2026-10-31T17:30:00Z")) // 00:30 1 Nov VN
	e.review(c, 2, "accepted", ts("2026-10-31T16:59:59Z")) // 23:59:59 31 Oct VN
	months := map[string]int64{}
	for _, m := range e.jobStats(fr, everything()).Monthly {
		months[m.Month] = m.FreelancerAcceptedVND
	}
	if months["2026-11"] != 1000000 || months["2026-10"] != 2000000 {
		t.Fatalf("%v", months)
	}
	cut := e.jobStats(fr, StatsRange{From: ts("2026-10-01T00:00:00+07:00"), To: *ts("2026-11-01T00:00:00+07:00")})
	if cut.Freelancer.AcceptedValueVND != 2000000 {
		t.Fatalf("to is exclusive at VN midnight: %+v", cut.Freelancer)
	}
}

func TestJobStats_ClientAndFreelancerSameAccount_SidesSeparate(t *testing.T) {
	e := newEnv(t)
	me := uuid.New()
	a := e.hire(me, uuid.New(), "signed", tOct, 1000000) // me as client
	e.review(a, 1, "accepted", tNov)
	b := e.hire(uuid.New(), me, "signed", tOct, 3000000) // me as freelancer
	e.review(b, 1, "accepted", tNov)
	got := e.jobStats(me, everything())
	if got.Client.AcceptedValueVND != 1000000 || got.Freelancer.AcceptedValueVND != 3000000 ||
		len(got.Monthly) != 1 || got.Monthly[0].ClientAcceptedVND != 1000000 || got.Monthly[0].FreelancerAcceptedVND != 3000000 {
		t.Fatalf("%+v", got)
	}
}

func TestJobStats_OtherAccount_SeesNothing(t *testing.T) {
	e := newEnv(t)
	c := e.hire(uuid.New(), uuid.New(), "signed", tOct, 1000000)
	e.review(c, 1, "accepted", tNov)
	got := e.jobStats(uuid.New(), everything())
	if got.Client != (repository.ClientJobStats{}) || got.Freelancer != (repository.FreelancerJobStats{}) ||
		got.Monthly == nil || len(got.Monthly) != 0 || got.AsOf.IsZero() {
		t.Fatalf("%+v", got)
	}
}
