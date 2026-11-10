package usecase

import (
	"context"
	"errors"
	"slices"
	"testing"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
)

// A replacement draft that copies the terminated contract (plan 2026-10-22-dot3-phan-b, Q13, Q14).

// reopenedForReplacement terminates a contract with three milestones and non-default terms, reopens
// the job with the same deadline and returns the live applicant's proposal to hire instead.
func (e *contractEnv) reopenedForReplacement() (c Viewer, jobID uuid.UUID, old *ContractView, next uuid.UUID) {
	e.t.Helper()
	ctx := context.Background()
	c, _, live, _, jobID, old := e.terminatedJob(validInput(tagOf()))
	if _, err := e.pool.Exec(ctx, `UPDATE job.contracts SET rights_kind = 'exclusive_license', license_term_months = 24,
		territory = 'Việt Nam', field = 'Thiết kế web', portfolio = 'after_days', portfolio_days = 30 WHERE id = $1`, old.Contract.ID); err != nil {
		e.t.Fatal(err)
	}
	// a terminated contract's milestones are frozen (0018); the fixture rewrites them with triggers off
	tx, err := e.pool.Begin(ctx)
	if err != nil {
		e.t.Fatal(err)
	}
	defer tx.Rollback(ctx) //nolint:errcheck // no-op after Commit
	if _, err := tx.Exec(ctx, `SET LOCAL session_replication_role = replica`); err != nil {
		e.t.Fatal(err)
	}
	if _, err := tx.Exec(ctx, `DELETE FROM job.contract_milestones WHERE contract_id = $1`, old.Contract.ID); err != nil {
		e.t.Fatal(err)
	}
	for i, m := range []entity.Milestone{
		{Title: "Phác thảo", AmountVND: 1_000_000, DueDate: dayFromNow(-2), ReviewDays: 4, MaxRevisions: 1},
		{Title: "Thiết kế chi tiết", AmountVND: 2_000_000, DueDate: dayFromNow(20), ReviewDays: 5, MaxRevisions: 2},
		{Title: "Bàn giao", AmountVND: 3_000_000, DueDate: dayFromNow(40), ReviewDays: 7, MaxRevisions: 3},
	} {
		if _, err := tx.Exec(ctx, `INSERT INTO job.contract_milestones (id, contract_id, seq, title, amount_vnd, due_date,
			review_days, max_revisions) VALUES ($1,$2,$3,$4,$5,$6::date,$7,$8)`, uuid.New(), old.Contract.ID, i+1, m.Title,
			m.AmountVND, m.DueDate, m.ReviewDays, m.MaxRevisions); err != nil {
			e.t.Fatal(err)
		}
	}
	if err := tx.Commit(ctx); err != nil {
		e.t.Fatal(err)
	}
	if _, err := e.jobs.Reopen(ctx, c, jobID, e.stored(jobID).Deadline); err != nil {
		e.t.Fatal(err)
	}
	ps, err := e.props.ListForJob(ctx, c, jobID)
	if err != nil {
		e.t.Fatal(err)
	}
	i := slices.IndexFunc(ps, func(p entity.Proposal) bool { return p.FreelancerID == live.AccountID })
	if i < 0 {
		e.t.Fatal("no proposal of the live applicant")
	}
	return c, jobID, old, ps[i].ID
}

func TestContractCreate_CopyFromTerminated_TermsAndChosenMilestones(t *testing.T) {
	e := newContractEnv(t)
	ctx := context.Background()
	c, jobID, old, pid := e.reopenedForReplacement()
	cv, err := e.cons.Create(ctx, c, jobID, pid, &CopyFrom{ContractID: old.Contract.ID, MilestoneSeqs: []int{3, 1}})
	if err != nil {
		t.Fatalf("Create with copy_from: %v", err)
	}
	k := cv.Contract
	if k.RightsKind != rightsExclusiveLicense || k.LicenseTermMonths != 24 || k.Territory != "Việt Nam" || k.Field != "Thiết kế web" ||
		k.Portfolio != portfolioAfterDays || k.PortfolioDays != 30 || k.Status != contractDraft || k.Version != 1 {
		t.Fatalf("copied terms = %+v", k)
	}
	got := cv.Milestones
	if len(got) != 2 || got[0].Seq != 1 || got[0].Title != "Phác thảo" || got[0].AmountVND != 1_000_000 || got[0].DueDate != dayFromNow(-2) ||
		got[0].ReviewDays != 4 || got[0].MaxRevisions != 1 || got[1].Seq != 2 || got[1].Title != "Bàn giao" || got[1].MaxRevisions != 3 {
		t.Fatalf("copied milestones = %+v, want seq 1 and 3 renumbered 1, 2", got)
	}
	// the past due date is the client's to fix: sending refuses it as any other
	if _, err := e.cons.SetParty(ctx, c, k.ID, clientParty); err != nil {
		t.Fatal(err)
	}
	var ve *ValidationError
	if _, err := e.cons.Send(ctx, c, k.ID); !errors.As(err, &ve) || ve.Fields["milestones.0.due_date"] == "" {
		t.Fatalf("send with a past due date: %v", err)
	}
}

func TestContractCreate_CopyFrom_NoMilestones_DefaultFromProposal(t *testing.T) {
	e := newContractEnv(t)
	c, jobID, old, pid := e.reopenedForReplacement()
	cv, err := e.cons.Create(context.Background(), c, jobID, pid, &CopyFrom{ContractID: old.Contract.ID})
	if err != nil {
		t.Fatal(err)
	}
	if cv.Contract.RightsKind != rightsExclusiveLicense || len(cv.Milestones) != 1 || cv.Milestones[0].Title != defaultMilestoneTitle {
		t.Fatalf("copy without milestones = %+v %+v", cv.Contract, cv.Milestones)
	}
}

func TestContractCreate_CopyFrom_NotTerminatedOrOtherJob_400(t *testing.T) {
	e := newContractEnv(t)
	ctx := context.Background()
	c, jobID, _, pid := e.reopenedForReplacement()
	_, _, _, signed := e.hired(validInput(tagOf()))
	_, _, _, _, _, otherTerminated := e.terminatedJob(validInput(tagOf()))
	for name, id := range map[string]uuid.UUID{"signed contract of another job": signed.Contract.ID,
		"terminated contract of another job": otherTerminated.Contract.ID, "no such contract": uuid.New()} {
		var ve *ValidationError
		if _, err := e.cons.Create(ctx, c, jobID, pid, &CopyFrom{ContractID: id}); !errors.As(err, &ve) || ve.Fields["copy_from.contract_id"] == "" {
			t.Fatalf("%s: %v, want a copy_from.contract_id field error", name, err)
		}
	}
	var n int
	if err := e.pool.QueryRow(ctx, `SELECT count(*) FROM job.contracts WHERE job_id = $1 AND status = 'draft'`, jobID).Scan(&n); err != nil || n != 0 {
		t.Fatalf("a refused copy created a contract (%d, %v)", n, err)
	}
}

func TestContractCreate_CopyFrom_BadSeqs_400(t *testing.T) {
	e := newContractEnv(t)
	ctx := context.Background()
	c, jobID, old, pid := e.reopenedForReplacement()
	for _, seqs := range [][]int{{4}, {0}, {1, 1}, {1, 2, 3, 1, 2, 3}} {
		var ve *ValidationError
		if _, err := e.cons.Create(ctx, c, jobID, pid, &CopyFrom{ContractID: old.Contract.ID, MilestoneSeqs: seqs}); !errors.As(err, &ve) ||
			ve.Fields["copy_from.milestone_seqs"] == "" {
			t.Fatalf("seqs %v: %v, want a copy_from.milestone_seqs field error", seqs, err)
		}
	}
}

func TestBoardGet_MilestoneProgress(t *testing.T) {
	e := newBoardEnv(t)
	ctx := context.Background()
	_, f, _, id, bv := e.withBoard()
	if len(bv.MilestoneProgress) != len(bv.Milestones) || len(bv.MilestoneProgress) == 0 {
		t.Fatalf("milestone_progress = %+v for milestones %+v", bv.MilestoneProgress, bv.Milestones)
	}
	seq := bv.Milestones[0].Seq
	if p := bv.MilestoneProgress[0]; p.Seq != seq || p.Percent != 0 || p.UnitsTotal != 0 {
		t.Fatalf("progress before any card = %+v", p)
	}
	todo, done := bv.Columns[0].ID, bv.Columns[len(bv.Columns)-1].ID
	tag := func(card uuid.UUID, title string, ms *int) {
		t.Helper()
		if _, err := e.boards.UpdateCard(ctx, f, id, card, CardInput{Title: title, MilestoneSeq: ms}); err != nil {
			t.Fatal(err)
		}
	}
	tag(e.mustCard(f, id, done, "Xong rồi"), "Xong rồi", &seq)
	tag(e.mustCard(f, id, todo, "Đang làm"), "Đang làm", &seq)
	e.mustCard(f, id, done, "Không gắn milestone")
	bv, err := e.boards.Get(ctx, &f, id)
	if err != nil {
		t.Fatal(err)
	}
	if p := bv.MilestoneProgress[0]; p.Seq != seq || p.Percent != 50 || p.UnitsTotal != 2 {
		t.Fatalf("progress = %+v, want 50%% of 2 units", p)
	}
}
