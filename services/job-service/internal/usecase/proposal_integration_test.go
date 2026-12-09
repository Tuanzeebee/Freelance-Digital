package usecase

import (
	"context"
	"errors"
	"slices"
	"sync"
	"testing"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/repository"
)

func bothViewer() Viewer { return Viewer{AccountID: uuid.New(), Roles: []string{"BOTH"}} }

func goodProposal() ProposalInput {
	return ProposalInput{PriceVND: 3_000_000, Days: 10,
		CoverLetter: "I have built a dozen landing pages for small shops and can start on Monday with a mobile first layout."}
}

func newProposalEnv(t *testing.T) (*env, *ProposalUsecase) {
	e := newEnv(t)
	return e, NewProposalUsecase(repository.NewStore(e.pool))
}

// applicants reads the job as its owner (a closed job is private) and returns the applicant count.
func (e *env) applicants(owner Viewer, id uuid.UUID) int {
	e.t.Helper()
	got, err := e.jobs.Get(context.Background(), &owner, id)
	if err != nil {
		e.t.Fatalf("Get: %v", err)
	}
	return got.ApplicantsCount
}

func TestProposal_Submit_FreelancerOnOpenJob_Submitted(t *testing.T) {
	e, p := newProposalEnv(t)
	ctx, c, f := context.Background(), clientViewer(), freelancerViewer()
	job := e.open(c, validInput(tagOf()))
	if n := e.applicants(c, job); n != 0 {
		t.Fatalf("applicants before = %d, want 0", n)
	}
	in := goodProposal()
	got, err := p.Submit(ctx, f, job, in)
	if err != nil {
		t.Fatal(err)
	}
	if got.Status != "submitted" || got.JobID != job || got.FreelancerID != f.AccountID || got.PriceVND != in.PriceVND ||
		got.Days != in.Days || got.CoverLetter != in.CoverLetter || got.Flags == nil || len(got.Flags) != 0 ||
		got.WithdrawnAt != nil || got.CreatedAt.IsZero() {
		t.Fatalf("proposal = %+v", got)
	}
	if guest, err := e.jobs.Get(ctx, nil, job); err != nil || guest.ApplicantsCount != 1 {
		t.Fatalf("guest Get = %+v, %v, want applicants_count 1", guest, err)
	}
	if _, err = p.Submit(ctx, bothViewer(), job, in); err != nil {
		t.Fatalf("BOTH err = %v", err)
	}
	if n := e.applicants(c, job); n != 2 {
		t.Fatalf("applicants after two freelancers = %d, want 2", n)
	}
}

func TestProposal_Submit_PaddedCoverLetter_StoredTrimmed(t *testing.T) {
	e, p := newProposalEnv(t)
	job := e.open(clientViewer(), validInput(tagOf()))
	in := goodProposal()
	padded := ProposalInput{PriceVND: in.PriceVND, Days: in.Days, CoverLetter: "\n  " + in.CoverLetter + "  \n"}
	got, err := p.Submit(context.Background(), freelancerViewer(), job, padded)
	if err != nil || got.CoverLetter != in.CoverLetter {
		t.Fatalf("got %+v, %v, want the trimmed letter", got, err)
	}
}

func TestProposal_Submit_OffensiveCoverLetter_StoredMasked(t *testing.T) {
	e, p := newProposalEnv(t)
	job := e.open(clientViewer(), validInput(tagOf()))
	in := goodProposal()
	in.CoverLetter = "Brief này đéo rõ ràng nhưng tôi vẫn làm được, " + in.CoverLetter
	got, err := p.Submit(context.Background(), freelancerViewer(), job, in)
	if err != nil || got.CoverLetter != "Brief này *** rõ ràng nhưng tôi vẫn làm được, "+goodProposal().CoverLetter {
		t.Fatalf("got %+v, %v, want the masked letter (ADR-067)", got, err)
	}
}

func TestProposal_Submit_Invalid_ValidationError(t *testing.T) {
	e, p := newProposalEnv(t)
	ctx, c, f := context.Background(), clientViewer(), freelancerViewer()
	job := e.open(c, validInput(tagOf()))
	var ve *ValidationError
	if _, err := p.Submit(ctx, f, job, ProposalInput{PriceVND: 5, Days: 0, CoverLetter: "short"}); !errors.As(err, &ve) || len(ve.Fields) != 3 {
		t.Fatalf("err = %v, want ValidationError on three fields", err)
	}
	if _, err := p.Submit(ctx, f, uuid.New(), goodProposal()); !errors.Is(err, ErrNotFound) {
		t.Fatalf("unknown job err = %v, want ErrNotFound", err)
	}
	if n := e.applicants(c, job); n != 0 {
		t.Fatalf("invalid input stored a proposal: %d", n)
	}
}

func TestProposal_SubmitTwice_AlreadyApplied(t *testing.T) {
	e, p := newProposalEnv(t)
	ctx, c, f := context.Background(), clientViewer(), freelancerViewer()
	job := e.open(c, validInput(tagOf()))
	first, err := p.Submit(ctx, f, job, goodProposal())
	if err != nil {
		t.Fatal(err)
	}
	if _, err = p.Submit(ctx, f, job, goodProposal()); !errors.Is(err, ErrAlreadyApplied) {
		t.Fatalf("second submit err = %v, want ErrAlreadyApplied", err)
	}
	if n := e.applicants(c, job); n != 1 {
		t.Fatalf("applicants = %d, want 1", n)
	}
	w, err := p.Withdraw(ctx, f, first.ID)
	if err != nil || w.Status != "withdrawn" || w.WithdrawnAt == nil {
		t.Fatalf("withdraw = %+v, %v", w, err)
	}
	if n := e.applicants(c, job); n != 0 {
		t.Fatalf("applicants after withdraw = %d, want 0", n)
	}
	again, err := p.Submit(ctx, f, job, goodProposal())
	if err != nil || again.ID == first.ID || again.Status != "submitted" {
		t.Fatalf("resubmit = %+v, %v, want a new submitted proposal", again, err)
	}
	if n := e.applicants(c, job); n != 1 {
		t.Fatalf("applicants after resubmit = %d, want 1", n)
	}
}

// The unique index, not a pre-check, is the guard: parallel submits race and exactly one wins.
func TestProposal_SubmitParallel_ExactlyOneWins(t *testing.T) {
	e, p := newProposalEnv(t)
	ctx, c, f := context.Background(), clientViewer(), freelancerViewer()
	job := e.open(c, validInput(tagOf()))
	results := make(chan error, 8)
	var wg sync.WaitGroup
	for range 8 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			_, err := p.Submit(ctx, f, job, goodProposal())
			results <- err
		}()
	}
	wg.Wait()
	close(results)
	won, dup := 0, 0
	for err := range results {
		switch {
		case err == nil:
			won++
		case errors.Is(err, ErrAlreadyApplied):
			dup++
		default:
			t.Errorf("parallel submit err = %v", err)
		}
	}
	if won != 1 || dup != 7 || e.applicants(c, job) != 1 {
		t.Fatalf("parallel submits: %d won, %d duplicates, %d stored, want 1, 7 and 1", won, dup, e.applicants(c, job))
	}
}

func TestProposal_OwnJob_OwnJobError(t *testing.T) {
	e, p := newProposalEnv(t)
	b := bothViewer()
	job := e.open(b, validInput(tagOf()))
	if _, err := p.Submit(context.Background(), b, job, goodProposal()); !errors.Is(err, ErrOwnJob) {
		t.Fatalf("err = %v, want ErrOwnJob", err)
	}
	if n := e.applicants(b, job); n != 0 {
		t.Fatalf("applicants = %d, want 0", n)
	}
}

func TestProposal_DraftOrClosedJob_InvalidState(t *testing.T) {
	e, p := newProposalEnv(t)
	ctx, c, f := context.Background(), clientViewer(), freelancerViewer()
	draft := e.draft(c, validInput(tagOf()))
	closed := e.open(c, validInput(tagOf()))
	if _, err := e.jobs.Close(ctx, c, closed, "filled elsewhere"); err != nil {
		t.Fatal(err)
	}
	deleted := e.open(c, validInput(tagOf()))
	if err := e.jobs.Delete(ctx, c, deleted); err != nil {
		t.Fatal(err)
	}
	for name, job := range map[string]uuid.UUID{"draft": draft, "closed": closed} {
		if _, err := p.Submit(ctx, f, job, goodProposal()); !errors.Is(err, ErrInvalidState) {
			t.Errorf("%s err = %v, want ErrInvalidState", name, err)
		}
	}
	if _, err := p.Submit(ctx, f, deleted, goodProposal()); !errors.Is(err, ErrNotFound) {
		t.Errorf("deleted err = %v, want ErrNotFound", err)
	}
}

func TestProposal_ClientRole_Forbidden(t *testing.T) {
	e, p := newProposalEnv(t)
	ctx := context.Background()
	job := e.open(clientViewer(), validInput(tagOf()))
	for name, v := range map[string]Viewer{"client": clientViewer(), "moderator": modViewer(), "no roles": {AccountID: uuid.New()}} {
		if _, err := p.Submit(ctx, v, job, goodProposal()); !errors.Is(err, ErrForbidden) {
			t.Errorf("%s submit err = %v, want ErrForbidden", name, err)
		}
		if _, err := p.Withdraw(ctx, v, uuid.New()); !errors.Is(err, ErrForbidden) {
			t.Errorf("%s withdraw err = %v, want ErrForbidden", name, err)
		}
		if _, err := p.ListMine(ctx, v); !errors.Is(err, ErrForbidden) {
			t.Errorf("%s list-mine err = %v, want ErrForbidden", name, err)
		}
	}
}

func TestProposal_CoverLetterContact_Flagged(t *testing.T) {
	e, p := newProposalEnv(t)
	job := e.open(clientViewer(), validInput(tagOf()))
	in := goodProposal()
	in.CoverLetter = "I can do this quickly, add zalo 0912345678 and we can talk about the details of your landing page."
	got, err := p.Submit(context.Background(), freelancerViewer(), job, in)
	if err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(got.Flags, []string{"phone"}) {
		t.Fatalf("flags = %v, want [phone]", got.Flags)
	}
}

func TestProposal_ListForJob_OwnerOnly(t *testing.T) {
	e, p := newProposalEnv(t)
	ctx, c, f1, f2 := context.Background(), clientViewer(), freelancerViewer(), freelancerViewer()
	job := e.open(c, validInput(tagOf()))
	first, err := p.Submit(ctx, f1, job, goodProposal())
	if err != nil {
		t.Fatal(err)
	}
	second, err := p.Submit(ctx, f2, job, goodProposal())
	if err != nil {
		t.Fatal(err)
	}
	got, err := p.ListForJob(ctx, c, job)
	if err != nil || len(got) != 2 || got[0].ID != second.ID || got[1].ID != first.ID {
		t.Fatalf("owner list = %+v, %v, want newest first", got, err)
	}
	for name, v := range map[string]Viewer{"other freelancer": freelancerViewer(), "applicant": f1, "other client": clientViewer(), "moderator": modViewer()} {
		if got, err := p.ListForJob(ctx, v, job); !errors.Is(err, ErrNotFound) || got != nil {
			t.Errorf("%s: %v, %v, want ErrNotFound", name, got, err)
		}
	}
	if _, err = p.ListForJob(ctx, c, uuid.New()); !errors.Is(err, ErrNotFound) {
		t.Errorf("unknown job err = %v, want ErrNotFound", err)
	}
	if _, err = p.Withdraw(ctx, f1, first.ID); err != nil {
		t.Fatal(err)
	}
	if got, _ = p.ListForJob(ctx, c, job); len(got) != 1 || got[0].ID != second.ID {
		t.Fatalf("withdrawn proposal still listed for the client: %+v", got)
	}
	empty := e.open(c, validInput(tagOf()))
	if got, err = p.ListForJob(ctx, c, empty); err != nil || got == nil || len(got) != 0 {
		t.Fatalf("empty list = %#v, %v, want a non-nil empty slice", got, err)
	}
}

func TestProposal_Withdraw_OwnerOnlyAndIdempotent(t *testing.T) {
	e, p := newProposalEnv(t)
	ctx, c, f := context.Background(), clientViewer(), freelancerViewer()
	job := e.open(c, validInput(tagOf()))
	sub, err := p.Submit(ctx, f, job, goodProposal())
	if err != nil {
		t.Fatal(err)
	}
	if _, err = p.Withdraw(ctx, freelancerViewer(), sub.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("stranger err = %v, want ErrNotFound", err)
	}
	if _, err = p.Withdraw(ctx, f, uuid.New()); !errors.Is(err, ErrNotFound) {
		t.Fatalf("unknown id err = %v, want ErrNotFound", err)
	}
	if n := e.applicants(c, job); n != 1 {
		t.Fatalf("a refused withdraw changed the count: %d", n)
	}
	w1, err := p.Withdraw(ctx, f, sub.ID)
	if err != nil {
		t.Fatal(err)
	}
	w2, err := p.Withdraw(ctx, f, sub.ID)
	if err != nil || w2.Status != "withdrawn" || w2.WithdrawnAt == nil || !w2.WithdrawnAt.Equal(*w1.WithdrawnAt) || !w2.UpdatedAt.Equal(w1.UpdatedAt) {
		t.Fatalf("second withdraw = %+v, %v, want the first result unchanged", w2, err)
	}
}

func TestProposal_CloseJob_LeavesProposalsAlone(t *testing.T) {
	e, p := newProposalEnv(t)
	ctx, c, f := context.Background(), clientViewer(), freelancerViewer()
	job := e.open(c, validInput(tagOf()))
	sub, err := p.Submit(ctx, f, job, goodProposal())
	if err != nil {
		t.Fatal(err)
	}
	if _, err = e.jobs.Close(ctx, c, job, "hired someone else"); err != nil {
		t.Fatal(err)
	}
	if got, err := p.ListForJob(ctx, c, job); err != nil || len(got) != 1 || got[0].Status != "submitted" {
		t.Fatalf("after close: %+v, %v, want the proposal still submitted", got, err)
	}
	if n := e.applicants(c, job); n != 1 {
		t.Fatalf("applicants after close = %d, want 1", n)
	}
	mine, err := p.ListMine(ctx, f)
	if err != nil || len(mine) != 1 || mine[0].JobStatus != "closed" || mine[0].Proposal.Status != "submitted" {
		t.Fatalf("freelancer list = %+v, %v", mine, err)
	}
	if w, err := p.Withdraw(ctx, f, sub.ID); err != nil || w.Status != "withdrawn" {
		t.Fatalf("withdraw on a closed job = %+v, %v, want allowed", w, err)
	}
}

func TestProposal_ListMine_NewestFirstWithJob(t *testing.T) {
	e, p := newProposalEnv(t)
	ctx, c, f := context.Background(), clientViewer(), freelancerViewer()
	in1, in2, in3 := validInput(tagOf()), validInput(tagOf()), validInput(tagOf())
	in2.Title = "Second job title " + tagOf()
	j1, j2, j3 := e.open(c, in1), e.open(c, in2), e.open(c, in3)
	var subs [3]uuid.UUID
	for i, j := range []uuid.UUID{j1, j2, j3} {
		s, err := p.Submit(ctx, f, j, goodProposal())
		if err != nil {
			t.Fatal(err)
		}
		subs[i] = s.ID
	}
	if _, err := p.Withdraw(ctx, f, subs[0]); err != nil {
		t.Fatal(err)
	}
	if err := e.jobs.Delete(ctx, c, j3); err != nil {
		t.Fatal(err)
	}
	got, err := p.ListMine(ctx, f)
	if err != nil || len(got) != 2 {
		t.Fatalf("list = %+v, %v, want 2 (the proposal on the deleted job is hidden)", got, err)
	}
	if got[0].Proposal.ID != subs[1] || got[0].JobTitle != in2.Title || got[0].JobStatus != "open" ||
		got[1].Proposal.ID != subs[0] || got[1].JobTitle != in1.Title || got[1].Proposal.Status != "withdrawn" {
		t.Fatalf("list = %+v", got)
	}
	if none, err := p.ListMine(ctx, freelancerViewer()); err != nil || none == nil || len(none) != 0 {
		t.Fatalf("empty list = %#v, %v, want a non-nil empty slice", none, err)
	}
}

func TestProposal_ApplicantsCount_FilledOnEveryJobList(t *testing.T) {
	e, p := newProposalEnv(t)
	ctx, c := context.Background(), clientViewer()
	tag := tagOf()
	a, b, none := e.open(c, validInput(tag)), e.open(c, validInput(tag)), e.open(c, validInput(tag))
	for range 2 {
		if _, err := p.Submit(ctx, freelancerViewer(), b, goodProposal()); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := p.Submit(ctx, freelancerViewer(), a, goodProposal()); err != nil {
		t.Fatal(err)
	}
	quitter := freelancerViewer()
	s, err := p.Submit(ctx, quitter, a, goodProposal())
	if err != nil {
		t.Fatal(err)
	}
	if _, err = p.Withdraw(ctx, quitter, s.ID); err != nil {
		t.Fatal(err)
	}
	want := map[uuid.UUID]int{a: 1, b: 2, none: 0}
	check := func(name string, page *Page[JobView], err error) {
		t.Helper()
		if err != nil {
			t.Fatalf("%s: %v", name, err)
		}
		seen := 0
		for _, it := range page.Items {
			if w, ok := want[it.Job.ID]; ok {
				seen++
				if it.ApplicantsCount != w {
					t.Errorf("%s: job %s applicants = %d, want %d", name, it.Job.ID, it.ApplicantsCount, w)
				}
			}
		}
		if seen != 3 {
			t.Errorf("%s: saw %d of the 3 jobs", name, seen)
		}
	}
	open, err := e.jobs.ListOpen(ctx, OpenFilter{Skills: []string{tag}})
	check("ListOpen", open, err)
	mine, err := e.jobs.ListMine(ctx, c, "open", "")
	check("ListMine", mine, err)
	for id, w := range want {
		if got, err := e.jobs.Get(ctx, &c, id); err != nil || got.ApplicantsCount != w {
			t.Errorf("Get %s: %+v, %v, want %d", id, got, err, w)
		}
	}
}

func TestStore_ApplicantsCount_NoIDs_EmptyMap(t *testing.T) {
	e, _ := newProposalEnv(t)
	got, err := repository.NewStore(e.pool).ApplicantsCount(context.Background(), nil)
	if err != nil || got == nil || len(got) != 0 {
		t.Fatalf("got %#v, %v, want an empty map", got, err)
	}
}
