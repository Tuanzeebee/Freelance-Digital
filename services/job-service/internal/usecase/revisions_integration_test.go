package usecase

import (
	"context"
	"errors"
	"slices"
	"strings"
	"testing"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
)

// Edits of an open job (spec 2026-10-20-dot1 D12), the reconfirmation they ask for (D13) and job.updated.

const newDescription = "A new description that is long enough to pass the publish rules, now with a fourth section."

// withApplicants opens a public job for c and has n fresh freelancers apply; it returns the job's input so a
// test can change one field and Update with it.
func (e *env) withApplicants(p *ProposalUsecase, c Viewer, n int) (uuid.UUID, JobInput, []Viewer, []*entity.Proposal) {
	e.t.Helper()
	in := validInput(tagOf())
	id := e.open(c, in)
	var fs []Viewer
	var props []*entity.Proposal
	for range n {
		f := freelancerViewer()
		prop, err := p.Submit(context.Background(), f, id, goodProposal())
		if err != nil {
			e.t.Fatalf("Submit: %v", err)
		}
		fs, props = append(fs, f), append(props, prop)
	}
	return id, in, fs, props
}

func (e *env) update(c Viewer, id uuid.UUID, in JobInput) {
	e.t.Helper()
	if _, err := e.jobs.Update(context.Background(), c, id, in); err != nil {
		e.t.Fatalf("Update: %v", err)
	}
}

func (e *env) revisions(v Viewer, id uuid.UUID) []entity.JobRevision {
	e.t.Helper()
	rs, err := e.jobs.Revisions(context.Background(), &v, id)
	if err != nil {
		e.t.Fatalf("Revisions: %v", err)
	}
	return rs
}

// pending maps each proposal of the job to its reconfirm_revision (0 = nothing pending).
func pending(t *testing.T, p *ProposalUsecase, c Viewer, id uuid.UUID) map[uuid.UUID]int {
	t.Helper()
	ps, err := p.ListForJob(context.Background(), c, id)
	if err != nil {
		t.Fatal(err)
	}
	out := map[uuid.UUID]int{}
	for _, x := range ps {
		out[x.ID] = 0
		if x.ReconfirmRevision != nil {
			out[x.ID] = *x.ReconfirmRevision
		}
	}
	return out
}

func idStrings(vs []Viewer) []string {
	out := make([]string, len(vs))
	for i, v := range vs {
		out[i] = v.AccountID.String()
	}
	slices.Sort(out)
	return out
}

func anyStrings(v any) []string {
	var out []string
	for _, x := range v.([]any) {
		out = append(out, x.(string))
	}
	slices.Sort(out)
	return out
}

func TestUpdate_OpenWithApplicants_RevisionFlagAndEvent(t *testing.T) {
	e, p := newProposalEnv(t)
	c := clientViewer()
	id, in, fs, props := e.withApplicants(p, c, 2)
	old := in.Description
	in.Description = newDescription
	e.update(c, id, in)

	rs := e.revisions(c, id)
	if len(rs) != 1 || rs[0].Revision != 1 || !rs[0].Important || len(rs[0].Changed) != 1 ||
		rs[0].Changed["description"] != [2]any{old, newDescription} {
		t.Fatalf("revisions = %+v", rs)
	}
	if got := pending(t, p, c, id); got[props[0].ID] != 1 || got[props[1].ID] != 1 {
		t.Fatalf("reconfirm_revision = %v, want 1 for both", got)
	}
	rows := e.outbox(id, "job.updated")
	if len(rows) != 1 {
		t.Fatalf("job.updated events = %d, want 1", len(rows))
	}
	wantEnvelope(t, rows[0])
	wantKeys(t, rows[0], "event_id", "schema_version", "job_id", "job_title", "client_id", "revision", "changed_fields",
		"important", "applicant_ids", "occurred_at")
	f := rows[0].Fields
	if f["revision"] != float64(1) || f["important"] != true || !slices.Equal(anyStrings(f["changed_fields"]), []string{"description"}) ||
		!slices.Equal(anyStrings(f["applicant_ids"]), idStrings(fs)) {
		t.Fatalf("payload = %s", rows[0].Raw)
	}
}

func TestUpdate_EventPayload_HasNoValues(t *testing.T) {
	e, p := newProposalEnv(t)
	c := clientViewer()
	id, in, _, _ := e.withApplicants(p, c, 1)
	old := in.Description
	in.Description, in.BudgetMaxVND = newDescription, 1_750_000
	e.update(c, id, in)
	rows := e.outbox(id, "job.updated")
	if len(rows) != 1 {
		t.Fatalf("job.updated events = %d, want 1", len(rows))
	}
	for _, leak := range []string{old, newDescription, "1750000", "2000000"} {
		if strings.Contains(rows[0].Raw, leak) {
			t.Fatalf("payload carries %q: %s", leak, rows[0].Raw)
		}
	}
	if !slices.Equal(anyStrings(rows[0].Fields["changed_fields"]), []string{"budget_max_vnd", "description"}) {
		t.Fatalf("changed_fields = %v", rows[0].Fields["changed_fields"])
	}
}

func TestUpdate_TitleOnly_NoFlag_EventImportantFalse(t *testing.T) {
	e, p := newProposalEnv(t)
	c := clientViewer()
	id, in, _, props := e.withApplicants(p, c, 1)
	in.Title += " v2"
	e.update(c, id, in)
	if rs := e.revisions(c, id); len(rs) != 1 || rs[0].Important {
		t.Fatalf("revisions = %+v, want one, not important", rs)
	}
	if got := pending(t, p, c, id); got[props[0].ID] != 0 {
		t.Fatalf("reconfirm_revision = %v, want none", got)
	}
	rows := e.outbox(id, "job.updated")
	if len(rows) != 1 || rows[0].Fields["important"] != false { // false, not absent: a missing key reads as nil
		t.Fatalf("job.updated = %+v", rows)
	}
}

func TestUpdate_RejectedApplicant_NotFlaggedNotNotified(t *testing.T) {
	e, p := newProposalEnv(t)
	c := clientViewer()
	id, in, fs, props := e.withApplicants(p, c, 2)
	if _, err := p.SetClientStatus(context.Background(), c, id, props[0].ID, "rejected"); err != nil {
		t.Fatal(err)
	}
	in.Description = newDescription
	e.update(c, id, in)
	if got := pending(t, p, c, id); got[props[0].ID] != 0 || got[props[1].ID] != 1 {
		t.Fatalf("reconfirm_revision = %v, want the rejected one untouched", got)
	}
	rows := e.outbox(id, "job.updated")
	if len(rows) != 1 || !slices.Equal(anyStrings(rows[0].Fields["applicant_ids"]), idStrings(fs[1:])) {
		t.Fatalf("job.updated = %+v, want only the live applicant", rows)
	}
}

func TestUpdate_NoApplicants_RevisionNoEvent(t *testing.T) {
	e, p := newProposalEnv(t)
	c := clientViewer()
	id, in, _, _ := e.withApplicants(p, c, 0)
	in.Description = newDescription
	e.update(c, id, in)
	if rs := e.revisions(c, id); len(rs) != 1 {
		t.Fatalf("revisions = %d, want 1", len(rs))
	}
	if rows := e.outbox(id, "job.updated"); len(rows) != 0 {
		t.Fatalf("job.updated events = %d, want 0 (nobody to tell)", len(rows))
	}
}

func TestUpdate_Draft_NoRevision(t *testing.T) {
	e := newEnv(t)
	c := clientViewer()
	in := validInput(tagOf())
	id := e.draft(c, in)
	in.Description = newDescription
	e.update(c, id, in)
	if rs := e.revisions(c, id); len(rs) != 0 {
		t.Fatalf("revisions of a draft = %+v, want none", rs)
	}
}

func TestUpdate_SameBody_NoRevision(t *testing.T) {
	e, p := newProposalEnv(t)
	c := clientViewer()
	id, in, _, props := e.withApplicants(p, c, 1)
	e.update(c, id, in)
	in.Skills = []string{in.Skills[1], in.Skills[0]} // the same set
	e.update(c, id, in)
	if rs := e.revisions(c, id); len(rs) != 0 {
		t.Fatalf("revisions = %+v, want none", rs)
	}
	if got := pending(t, p, c, id); got[props[0].ID] != 0 {
		t.Fatalf("reconfirm_revision = %v, want none", got)
	}
	if rows := e.outbox(id, "job.updated"); len(rows) != 0 {
		t.Fatalf("job.updated events = %d, want 0", len(rows))
	}
}

func TestUpdate_TwiceImportant_FlagOverwritten(t *testing.T) {
	e, p := newProposalEnv(t)
	c := clientViewer()
	id, in, _, props := e.withApplicants(p, c, 1)
	in.Description = newDescription
	e.update(c, id, in)
	in.DurationDays = 21
	e.update(c, id, in)
	rs := e.revisions(c, id)
	if len(rs) != 2 || rs[0].Revision != 2 || rs[1].Revision != 1 || rs[0].Changed["duration_days"] != [2]any{float64(14), float64(21)} {
		t.Fatalf("revisions = %+v, want 2 then 1", rs)
	}
	if got := pending(t, p, c, id); got[props[0].ID] != 2 {
		t.Fatalf("reconfirm_revision = %v, want 2", got)
	}
}

func TestRevisions_OwnerAndSignedFreelancer_Read(t *testing.T) {
	e := newEnv(t)
	c := clientViewer()
	in := ndaInput(tagOf())
	id := e.open(c, in)
	in.Description = newDescription
	e.update(c, id, in)
	for _, v := range []Viewer{c, e.signed(id), modViewer()} {
		if rs := e.revisions(v, id); len(rs) != 1 || rs[0].Changed["description"][1] != newDescription {
			t.Fatalf("revisions for %v = %+v", v.Roles, rs)
		}
	}
}

func TestRevisions_NDAUnsigned_Denied(t *testing.T) {
	e := newEnv(t)
	c := clientViewer()
	in := ndaInput(tagOf())
	id := e.open(c, in)
	in.Description = newDescription
	e.update(c, id, in)
	f := freelancerViewer()
	if _, err := e.jobs.Revisions(context.Background(), &f, id); !errors.Is(err, ErrNDARequired) {
		t.Fatalf("unsigned Revisions = %v, want ErrNDARequired", err)
	}
}

func TestRevisions_OtherFreelancer_PublicJob_Read(t *testing.T) {
	e, p := newProposalEnv(t)
	c := clientViewer()
	id, in, _, _ := e.withApplicants(p, c, 0)
	in.DurationDays = 20
	e.update(c, id, in)
	if rs := e.revisions(freelancerViewer(), id); len(rs) != 1 {
		t.Fatalf("revisions = %+v, want 1", rs)
	}
}

func TestReconfirm_Valid_ClearsFlag(t *testing.T) {
	e, p := newProposalEnv(t)
	ctx, c := context.Background(), clientViewer()
	id, in, fs, props := e.withApplicants(p, c, 1)
	in.Description = newDescription
	e.update(c, id, in)
	got, err := p.Reconfirm(ctx, fs[0], props[0].ID, 1, 3_500_000, 12)
	if err != nil {
		t.Fatal(err)
	}
	if got.PriceVND != 3_500_000 || got.Days != 12 || got.ReconfirmRevision != nil || got.ReconfirmedAt == nil {
		t.Fatalf("reconfirmed = %+v", got)
	}
	ps, err := p.ListForJob(ctx, c, id)
	if err != nil || len(ps) != 1 || ps[0].PriceVND != 3_500_000 || ps[0].Days != 12 || ps[0].ReconfirmRevision != nil ||
		ps[0].ReconfirmedAt == nil || ps[0].CoverLetter != props[0].CoverLetter {
		t.Fatalf("stored = %+v, %v", ps, err)
	}
}

func TestReconfirm_StaleRevision_JobChanged(t *testing.T) {
	e, p := newProposalEnv(t)
	c := clientViewer()
	id, in, fs, props := e.withApplicants(p, c, 1)
	in.Description = newDescription
	e.update(c, id, in)
	in.Deliverables = append(in.Deliverables, "Style guide")
	e.update(c, id, in)
	if _, err := p.Reconfirm(context.Background(), fs[0], props[0].ID, 1, 3_000_000, 10); !errors.Is(err, ErrJobChanged) {
		t.Fatalf("Reconfirm(stale) = %v, want ErrJobChanged", err)
	}
	if got := pending(t, p, c, id); got[props[0].ID] != 2 {
		t.Fatalf("reconfirm_revision = %v, want 2 still pending", got)
	}
}

func TestReconfirm_NothingPending_InvalidState(t *testing.T) {
	e, p := newProposalEnv(t)
	_, _, fs, props := e.withApplicants(p, clientViewer(), 1)
	if _, err := p.Reconfirm(context.Background(), fs[0], props[0].ID, 1, 3_000_000, 10); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("Reconfirm(nothing pending) = %v, want ErrInvalidState", err)
	}
}

func TestReconfirm_OtherFreelancer_NotFound(t *testing.T) {
	e, p := newProposalEnv(t)
	c := clientViewer()
	id, in, _, props := e.withApplicants(p, c, 1)
	in.Description = newDescription
	e.update(c, id, in)
	if _, err := p.Reconfirm(context.Background(), freelancerViewer(), props[0].ID, 1, 3_000_000, 10); !errors.Is(err, ErrNotFound) {
		t.Fatalf("Reconfirm by another freelancer = %v, want ErrNotFound", err)
	}
	if _, err := p.Reconfirm(context.Background(), c, props[0].ID, 1, 3_000_000, 10); !errors.Is(err, ErrForbidden) {
		t.Fatalf("Reconfirm by the client = %v, want ErrForbidden (like Withdraw)", err)
	}
	if _, err := p.Reconfirm(context.Background(), freelancerViewer(), uuid.New(), 1, 3_000_000, 10); !errors.Is(err, ErrNotFound) {
		t.Fatalf("Reconfirm(unknown) = %v, want ErrNotFound", err)
	}
}

func TestReconfirm_ClosedJob_InvalidState(t *testing.T) {
	e, p := newProposalEnv(t)
	ctx, c := context.Background(), clientViewer()
	id, in, fs, props := e.withApplicants(p, c, 1)
	in.Description = newDescription
	e.update(c, id, in)
	if _, err := e.jobs.Close(ctx, c, id, "filled"); err != nil {
		t.Fatal(err)
	}
	if _, err := p.Reconfirm(ctx, fs[0], props[0].ID, 1, 3_000_000, 10); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("Reconfirm(closed) = %v, want ErrInvalidState", err)
	}
}

func TestReconfirm_RejectedProposal_InvalidState(t *testing.T) {
	e, p := newProposalEnv(t)
	ctx, c := context.Background(), clientViewer()
	id, in, fs, props := e.withApplicants(p, c, 1)
	in.Description = newDescription
	e.update(c, id, in) // flagged first, rejected after: nothing left to keep
	if _, err := p.SetClientStatus(ctx, c, id, props[0].ID, "rejected"); err != nil {
		t.Fatal(err)
	}
	if _, err := p.Reconfirm(ctx, fs[0], props[0].ID, 1, 3_000_000, 10); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("Reconfirm(rejected) = %v, want ErrInvalidState", err)
	}
}

func TestReconfirm_PriceOutOfRange_Validation(t *testing.T) {
	e, p := newProposalEnv(t)
	c := clientViewer()
	id, in, fs, props := e.withApplicants(p, c, 1)
	in.Description = newDescription
	e.update(c, id, in)
	_, err := p.Reconfirm(context.Background(), fs[0], props[0].ID, 1, 1, 0)
	var ve *ValidationError
	if !errors.As(err, &ve) || ve.Fields["price_vnd"] == "" || ve.Fields["days"] == "" {
		t.Fatalf("Reconfirm(bad terms) = %v, want price_vnd and days", err)
	}
	if got := pending(t, p, c, id); got[props[0].ID] != 1 {
		t.Fatalf("reconfirm_revision = %v, want still pending", got)
	}
}

func TestRevisionsTable_UpdateDeleteTruncate_Rejected(t *testing.T) {
	e, p := newProposalEnv(t)
	ctx, c := context.Background(), clientViewer()
	id, in, _, _ := e.withApplicants(p, c, 0)
	in.Description = newDescription
	e.update(c, id, in)
	for _, sql := range []string{
		`UPDATE job.job_revisions SET important = NOT important WHERE job_id = $1`,
		`DELETE FROM job.job_revisions WHERE job_id = $1`,
	} {
		if _, err := e.pool.Exec(ctx, sql, id); err == nil || !strings.Contains(err.Error(), "append-only") {
			t.Fatalf("%s: %v, want the append-only refusal", sql, err)
		}
	}
	if _, err := e.pool.Exec(ctx, `TRUNCATE job.job_revisions`); err == nil || !strings.Contains(err.Error(), "append-only") {
		t.Fatalf("TRUNCATE: %v, want the append-only refusal", err)
	}
	if rs := e.revisions(c, id); len(rs) != 1 {
		t.Fatalf("revisions after refused writes = %d, want 1", len(rs))
	}
}

// A revision shows an nda job's details, so reading one is logged like GET /jobs/:id (ADR-012 Q5): once per hour per
// reader, never the owner, and a read that cannot be logged does not happen.
func TestRevisions_NDASigned_LoggedAndFailClosed(t *testing.T) {
	e := newEnv(t)
	c := clientViewer()
	in := ndaInput(tagOf())
	id := e.open(c, in)
	in.Description = newDescription
	e.update(c, id, in)
	f := e.signed(id)
	e.revisions(f, id)
	e.revisions(c, id)
	if rows := e.accessRows(id); len(rows) != 1 || rows[0].AccountID != f.AccountID || rows[0].Action != "view_details" {
		t.Fatalf("access log = %+v, want one view_details by the signer", rows)
	}
	g := e.signed(id)
	e.failAccessLogFor(g.AccountID)
	if rs, err := e.jobs.Revisions(context.Background(), &g, id); err == nil || rs != nil {
		t.Fatalf("Revisions = %+v, %v; want the log error and no data", rs, err)
	}
}

// Keeping a proposal is a new commitment to the job, so on an nda job it needs the current NDA, like Submit
// (ADR-014 C3): without it the freelancer cannot even read what changed.
func TestReconfirm_NDAJob_NeedsTheCurrentNDA(t *testing.T) {
	e, p := newProposalEnv(t)
	ctx, c := context.Background(), clientViewer()
	in := templateInput("general-v2")
	id := e.open(c, in)
	f := e.signed(id)
	prop, err := p.Submit(ctx, f, id, goodProposal())
	if err != nil {
		t.Fatal(err)
	}
	in.Description = newDescription
	e.update(c, id, in)
	e.newVersion(c, id, edited("A")) // f signed version 1 only
	if _, err := p.Reconfirm(ctx, f, prop.ID, 1, prop.PriceVND, prop.Days); !errors.Is(err, ErrNDARequired) {
		t.Fatalf("Reconfirm before signing v2 = %v, want ErrNDARequired", err)
	}
	if _, err := e.jobs.AcceptNDA(ctx, f, id, e.ndaHashOf(id), "ua"); err != nil {
		t.Fatal(err)
	}
	if _, err := p.Reconfirm(ctx, f, prop.ID, 1, prop.PriceVND, prop.Days); err != nil {
		t.Fatalf("Reconfirm after signing v2 = %v", err)
	}
}
