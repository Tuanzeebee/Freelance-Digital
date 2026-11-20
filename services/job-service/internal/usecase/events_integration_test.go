package usecase

import (
	"context"
	"encoding/json"
	"errors"
	"maps"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
)

// These tests pin the job.* event contract (spec 2026-10-19-dot0-thong-bao §3). The routing keys,
// exchange and payload keys are spelled out here, not taken from the code under test: the
// notification-service consumer reads exactly these.

type outboxRow struct {
	Exchange, Key string
	Raw           string
	Fields        map[string]any
}

// outbox lists the events of one job in insert order, optionally of one routing key. The database is
// shared by the tests, so rows are told apart by job id. With no key it lists the events for
// notification-service: job.match_requested goes to ai-service only (ADR-058) and is listed by its key.
func (e *env) outbox(jobID uuid.UUID, key string) []outboxRow {
	e.t.Helper()
	rows, err := e.pool.Query(context.Background(), `SELECT exchange, routing_key, payload::text FROM job.outbox
		WHERE payload->>'job_id' = $1 AND ($2 = '' AND routing_key <> 'job.match_requested' OR routing_key = $2)
		ORDER BY seq`, jobID.String(), key)
	if err != nil {
		e.t.Fatalf("read outbox: %v", err)
	}
	defer rows.Close()
	var out []outboxRow
	for rows.Next() {
		var r outboxRow
		if err := rows.Scan(&r.Exchange, &r.Key, &r.Raw); err != nil {
			e.t.Fatalf("scan outbox: %v", err)
		}
		if err := json.Unmarshal([]byte(r.Raw), &r.Fields); err != nil {
			e.t.Fatalf("outbox payload %q: %v", r.Raw, err)
		}
		out = append(out, r)
	}
	if err := rows.Err(); err != nil {
		e.t.Fatal(err)
	}
	return out
}

func keysOf(m map[string]any) []string { return slices.Sorted(maps.Keys(m)) }

func wantKeys(t *testing.T, r outboxRow, want ...string) {
	t.Helper()
	slices.Sort(want)
	if got := keysOf(r.Fields); !slices.Equal(got, want) {
		t.Fatalf("%s payload keys = %v, want %v", r.Key, got, want)
	}
}

// wantEnvelope checks what every job.* event carries: the exchange, a fresh event id, schema 1, UTC time.
func wantEnvelope(t *testing.T, r outboxRow) {
	t.Helper()
	if r.Exchange != "fdasmart.events" {
		t.Fatalf("exchange = %q, want fdasmart.events", r.Exchange)
	}
	if id, err := uuid.Parse(r.Fields["event_id"].(string)); err != nil || id == uuid.Nil {
		t.Fatalf("event_id = %v, want a uuid", r.Fields["event_id"])
	}
	if r.Fields["schema_version"] != float64(1) {
		t.Fatalf("schema_version = %v, want 1", r.Fields["schema_version"])
	}
	at, err := time.Parse(time.RFC3339Nano, r.Fields["occurred_at"].(string))
	if err != nil || !strings.HasSuffix(r.Fields["occurred_at"].(string), "Z") || time.Since(at) > time.Minute || time.Until(at) > time.Minute {
		t.Fatalf("occurred_at = %v (%v), want a recent UTC RFC3339 time", r.Fields["occurred_at"], err)
	}
}

// uuidList reads a JSON array of uuid strings, failing on a missing key or null.
func uuidList(t *testing.T, r outboxRow, key string) []string {
	t.Helper()
	arr, ok := r.Fields[key].([]any)
	if !ok {
		t.Fatalf("%s = %#v, want a JSON array", key, r.Fields[key])
	}
	out := make([]string, len(arr))
	for i, v := range arr {
		out[i] = v.(string)
	}
	slices.Sort(out)
	return out
}

func sortedStrings(us ...uuid.UUID) []string {
	out := make([]string, len(us))
	for i, u := range us {
		out[i] = u.String()
	}
	slices.Sort(out)
	return out
}

var proposalEventKeys = []string{"event_id", "schema_version", "job_id", "job_title", "client_id", "proposal_id", "freelancer_id", "occurred_at"}

func TestSubmit_Success_EnqueuesProposalSubmitted(t *testing.T) {
	e, p := newProposalEnv(t)
	c, f := clientViewer(), freelancerViewer()
	in := validInput(tagOf())
	job := e.open(c, in)
	got, err := p.Submit(context.Background(), f, job, goodProposal())
	if err != nil {
		t.Fatal(err)
	}
	rows := e.outbox(job, "")
	if len(rows) != 1 || rows[0].Key != "job.proposal_submitted" {
		t.Fatalf("outbox = %+v, want one job.proposal_submitted", rows)
	}
	r := rows[0]
	wantKeys(t, r, proposalEventKeys...)
	wantEnvelope(t, r)
	for k, want := range map[string]string{"job_id": job.String(), "job_title": in.Title, "client_id": c.AccountID.String(),
		"proposal_id": got.ID.String(), "freelancer_id": f.AccountID.String()} {
		if r.Fields[k] != want {
			t.Errorf("%s = %v, want %v", k, r.Fields[k], want)
		}
	}
}

func TestSubmit_Rejected_NoEvent(t *testing.T) {
	e, p := newProposalEnv(t)
	ctx, c, f := context.Background(), clientViewer(), freelancerViewer()

	dup := e.open(c, validInput(tagOf()))
	if _, err := p.Submit(ctx, f, dup, goodProposal()); err != nil {
		t.Fatal(err)
	}
	if _, err := p.Submit(ctx, f, dup, goodProposal()); !errors.Is(err, ErrAlreadyApplied) {
		t.Fatalf("second submit err = %v, want ErrAlreadyApplied", err)
	}
	if n := len(e.outbox(dup, "")); n != 1 {
		t.Fatalf("outbox rows after a refused second submit = %d, want only the first", n)
	}

	nda := e.open(c, ndaInput(tagOf()))
	if _, err := p.Submit(ctx, freelancerViewer(), nda, goodProposal()); !errors.Is(err, ErrNDARequired) {
		t.Fatalf("unsigned err = %v, want ErrNDARequired", err)
	}
	if n := len(e.outbox(nda, "")); n != 0 {
		t.Fatalf("outbox rows after ErrNDARequired = %d, want 0", n)
	}

	both := bothViewer()
	own := e.open(both, validInput(tagOf()))
	if _, err := p.Submit(ctx, both, own, goodProposal()); !errors.Is(err, ErrOwnJob) {
		t.Fatalf("own job err = %v, want ErrOwnJob", err)
	}
	if n := len(e.outbox(own, "")); n != 0 {
		t.Fatalf("outbox rows after ErrOwnJob = %d, want 0", n)
	}
}

func TestWithdraw_ResubmitCycle_OneEventPerTransition(t *testing.T) {
	e, p := newProposalEnv(t)
	ctx, c, f := context.Background(), clientViewer(), freelancerViewer()
	in := validInput(tagOf())
	job := e.open(c, in)

	first, err := p.Submit(ctx, f, job, goodProposal())
	if err != nil {
		t.Fatal(err)
	}
	if _, err = p.Withdraw(ctx, f, first.ID); err != nil {
		t.Fatal(err)
	}
	second, err := p.Submit(ctx, f, job, goodProposal())
	if err != nil {
		t.Fatal(err)
	}
	if _, err = p.Withdraw(ctx, f, second.ID); err != nil {
		t.Fatal(err)
	}
	if _, err = p.Withdraw(ctx, f, second.ID); err != nil { // repeating is a no-op: no third event
		t.Fatal(err)
	}
	if _, err = p.Withdraw(ctx, freelancerViewer(), second.ID); !errors.Is(err, ErrNotFound) { // someone else's: no event either
		t.Fatalf("stranger withdraw err = %v, want ErrNotFound", err)
	}

	if n := len(e.outbox(job, "job.proposal_submitted")); n != 2 {
		t.Fatalf("job.proposal_submitted rows = %d, want 2", n)
	}
	out := e.outbox(job, "job.proposal_withdrawn")
	if len(out) != 2 {
		t.Fatalf("job.proposal_withdrawn rows = %d, want 2", len(out))
	}
	for i, r := range out {
		wantKeys(t, r, proposalEventKeys...)
		wantEnvelope(t, r)
		if r.Fields["proposal_id"] != []uuid.UUID{first.ID, second.ID}[i].String() || r.Fields["freelancer_id"] != f.AccountID.String() ||
			r.Fields["job_id"] != job.String() || r.Fields["job_title"] != in.Title || r.Fields["client_id"] != c.AccountID.String() {
			t.Errorf("withdrawn[%d] = %v", i, r.Fields)
		}
	}
	if out[0].Fields["event_id"] == out[1].Fields["event_id"] {
		t.Error("two events share an event_id")
	}
}

func TestWithdraw_AfterJobDeleted_StillEmitsWithJobRef(t *testing.T) {
	e, p := newProposalEnv(t)
	ctx, c, f := context.Background(), clientViewer(), freelancerViewer()
	in := validInput(tagOf())
	job := e.open(c, in)
	pr, err := p.Submit(ctx, f, job, goodProposal())
	if err != nil {
		t.Fatal(err)
	}
	if err = e.jobs.Delete(ctx, c, job); err != nil {
		t.Fatal(err)
	}
	if _, err = p.Withdraw(ctx, f, pr.ID); err != nil {
		t.Fatalf("withdraw on a deleted job: %v", err)
	}
	out := e.outbox(job, "job.proposal_withdrawn")
	if len(out) != 1 || out[0].Fields["job_title"] != in.Title || out[0].Fields["client_id"] != c.AccountID.String() {
		t.Fatalf("withdrawn events = %+v, want one carrying the deleted job's title and owner", out)
	}
}

var closedOwnerKeys = []string{"event_id", "schema_version", "job_id", "job_title", "client_id", "closed_by", "applicant_ids", "occurred_at"}

func TestClose_Owner_EnqueuesApplicantsOnlyLive(t *testing.T) {
	e, p := newProposalEnv(t)
	ctx, c := context.Background(), clientViewer()
	in := validInput(tagOf())
	job := e.open(c, in)
	f1, f2, f3 := freelancerViewer(), freelancerViewer(), freelancerViewer()
	for _, f := range []Viewer{f1, f2, f3} {
		if _, err := p.Submit(ctx, f, job, goodProposal()); err != nil {
			t.Fatal(err)
		}
	}
	mine, err := p.ListMine(ctx, f3)
	if err != nil || len(mine) != 1 {
		t.Fatalf("ListMine = %+v, %v", mine, err)
	}
	if _, err = p.Withdraw(ctx, f3, mine[0].Proposal.ID); err != nil {
		t.Fatal(err)
	}

	if _, err = e.jobs.Close(ctx, c, job, "hired someone"); err != nil {
		t.Fatal(err)
	}
	rows := e.outbox(job, "job.closed")
	if len(rows) != 1 {
		t.Fatalf("job.closed rows = %d, want 1", len(rows))
	}
	r := rows[0]
	wantKeys(t, r, closedOwnerKeys...) // no reason for an owner close
	wantEnvelope(t, r)
	if r.Fields["closed_by"] != "owner" || r.Fields["job_id"] != job.String() || r.Fields["job_title"] != in.Title ||
		r.Fields["client_id"] != c.AccountID.String() {
		t.Fatalf("payload = %v", r.Fields)
	}
	if got, want := uuidList(t, r, "applicant_ids"), sortedStrings(f1.AccountID, f2.AccountID); !slices.Equal(got, want) {
		t.Fatalf("applicant_ids = %v, want the two live applicants %v", got, want)
	}
}

func TestClose_Moderator_ReasonWithoutPrefix(t *testing.T) {
	e, p := newProposalEnv(t)
	ctx, c, m, f := context.Background(), clientViewer(), modViewer(), freelancerViewer()
	job := e.open(c, validInput(tagOf()))
	if _, err := p.Submit(ctx, f, job, goodProposal()); err != nil {
		t.Fatal(err)
	}
	if _, err := e.jobs.Close(ctx, m, job, "  spam link  "); err != nil {
		t.Fatal(err)
	}
	rows := e.outbox(job, "job.closed")
	if len(rows) != 1 {
		t.Fatalf("job.closed rows = %d, want 1", len(rows))
	}
	r := rows[0]
	wantKeys(t, r, append([]string{"reason"}, closedOwnerKeys...)...)
	if r.Fields["reason"] != "spam link" || r.Fields["closed_by"] != "moderation" || r.Fields["client_id"] != c.AccountID.String() {
		t.Fatalf("payload = %v, want reason \"spam link\", closed_by moderation and the job owner as client", r.Fields)
	}
	if got, want := uuidList(t, r, "applicant_ids"), sortedStrings(f.AccountID); !slices.Equal(got, want) {
		t.Fatalf("applicant_ids = %v, want %v", got, want)
	}
	var stored string
	if err := e.pool.QueryRow(ctx, `SELECT close_reason FROM job.jobs WHERE id = $1`, job).Scan(&stored); err != nil || stored != "moderation: spam link" {
		t.Fatalf("jobs.close_reason = %q, %v, want the prefixed text", stored, err)
	}
}

func TestClose_AlreadyClosed_NoEvent(t *testing.T) {
	e, p := newProposalEnv(t)
	ctx, c, f := context.Background(), clientViewer(), freelancerViewer()
	job := e.open(c, validInput(tagOf()))
	if _, err := p.Submit(ctx, f, job, goodProposal()); err != nil {
		t.Fatal(err)
	}
	for who, v := range map[string]Viewer{"owner": c, "owner again": c, "moderator": modViewer()} {
		if _, err := e.jobs.Close(ctx, v, job, "again"); err != nil {
			t.Fatalf("%s: %v", who, err)
		}
	}
	if n := len(e.outbox(job, "job.closed")); n != 1 {
		t.Fatalf("job.closed rows = %d after closing a closed job twice more, want 1", n)
	}
}

func TestClose_NoApplicants_EventWithEmptyList(t *testing.T) {
	e := newEnv(t)
	c := clientViewer()
	job := e.open(c, validInput(tagOf()))
	if _, err := e.jobs.Close(context.Background(), c, job, "changed my mind"); err != nil {
		t.Fatal(err)
	}
	rows := e.outbox(job, "job.closed")
	if len(rows) != 1 {
		t.Fatalf("job.closed rows = %d, want 1", len(rows))
	}
	if !strings.Contains(strings.ReplaceAll(rows[0].Raw, " ", ""), `"applicant_ids":[]`) {
		t.Fatalf("payload = %s, want \"applicant_ids\": [] (not null, not missing)", rows[0].Raw)
	}
	if got := uuidList(t, rows[0], "applicant_ids"); len(got) != 0 {
		t.Fatalf("applicant_ids = %v, want empty", got)
	}
}

// The proposal list pages cap at 200; the event must carry every applicant.
func TestClose_300Applicants_OneEventAllIDs(t *testing.T) {
	e := newEnv(t)
	ctx, c := context.Background(), clientViewer()
	job := e.open(c, validInput(tagOf()))
	if _, err := e.pool.Exec(ctx, `INSERT INTO job.proposals (id, job_id, freelancer_id, price_vnd, days, cover_letter, status, created_at, updated_at)
		SELECT gen_random_uuid(), $1, gen_random_uuid(), 1000000, 5, repeat('x', 60), 'submitted', now(), now() FROM generate_series(1, 300)`, job); err != nil {
		t.Fatal(err)
	}
	var want []string
	rows, err := e.pool.Query(ctx, `SELECT freelancer_id::text FROM job.proposals WHERE job_id = $1`, job)
	if err != nil {
		t.Fatal(err)
	}
	for rows.Next() {
		var s string
		if err := rows.Scan(&s); err != nil {
			t.Fatal(err)
		}
		want = append(want, s)
	}
	rows.Close()
	slices.Sort(want)

	if _, err = e.jobs.Close(ctx, c, job, "done"); err != nil {
		t.Fatal(err)
	}
	evs := e.outbox(job, "job.closed")
	if len(evs) != 1 {
		t.Fatalf("job.closed rows = %d, want 1", len(evs))
	}
	if got := uuidList(t, evs[0], "applicant_ids"); len(want) != 300 || !slices.Equal(got, want) {
		t.Fatalf("applicant_ids has %d ids, want all %d", len(got), len(want))
	}
}

func TestDelete_OpenJobWithApplicants_EnqueuesClosed(t *testing.T) {
	e, p := newProposalEnv(t)
	ctx, c, f := context.Background(), clientViewer(), freelancerViewer()
	in := validInput(tagOf())
	job := e.open(c, in)
	if _, err := p.Submit(ctx, f, job, goodProposal()); err != nil {
		t.Fatal(err)
	}
	if err := e.jobs.Delete(ctx, c, job); err != nil {
		t.Fatal(err)
	}
	if err := e.jobs.Delete(ctx, c, job); !errors.Is(err, ErrNotFound) { // already deleted: no second event
		t.Fatalf("second delete err = %v, want ErrNotFound", err)
	}
	rows := e.outbox(job, "job.closed")
	if len(rows) != 1 {
		t.Fatalf("job.closed rows = %d, want 1", len(rows))
	}
	r := rows[0]
	wantKeys(t, r, closedOwnerKeys...)
	wantEnvelope(t, r)
	if r.Fields["closed_by"] != "owner" || r.Fields["job_title"] != in.Title || r.Fields["client_id"] != c.AccountID.String() {
		t.Fatalf("payload = %v", r.Fields)
	}
	if got, want := uuidList(t, r, "applicant_ids"), sortedStrings(f.AccountID); !slices.Equal(got, want) {
		t.Fatalf("applicant_ids = %v, want %v", got, want)
	}
}

func TestDelete_DraftOrNoApplicants_NoEvent(t *testing.T) {
	e, p := newProposalEnv(t)
	ctx, c := context.Background(), clientViewer()

	draft := e.draft(c, validInput(tagOf()))
	noOne := e.open(c, validInput(tagOf()))
	onlyWithdrawn := e.open(c, validInput(tagOf()))
	f := freelancerViewer()
	pr, err := p.Submit(ctx, f, onlyWithdrawn, goodProposal())
	if err != nil {
		t.Fatal(err)
	}
	if _, err = p.Withdraw(ctx, f, pr.ID); err != nil {
		t.Fatal(err)
	}
	closed := e.open(c, validInput(tagOf()))
	if _, err = p.Submit(ctx, freelancerViewer(), closed, goodProposal()); err != nil {
		t.Fatal(err)
	}
	if _, err = e.jobs.Close(ctx, c, closed, "done"); err != nil {
		t.Fatal(err)
	}

	for _, tc := range []struct {
		name string
		job  uuid.UUID
		want int // job.closed rows after Delete
	}{
		{"draft", draft, 0},
		{"open without applicants", noOne, 0},
		{"open with only a withdrawn proposal", onlyWithdrawn, 0},
		{"closed with a live proposal: only the event Close wrote", closed, 1},
	} {
		if err := e.jobs.Delete(ctx, c, tc.job); err != nil {
			t.Fatalf("%s: %v", tc.name, err)
		}
		if n := len(e.outbox(tc.job, "job.closed")); n != tc.want {
			t.Errorf("%s: job.closed rows = %d, want %d", tc.name, n, tc.want)
		}
	}
}

func TestEvents_NDAJob_PayloadHasNoConfidentialFields(t *testing.T) {
	e, p := newProposalEnv(t)
	ctx, c, m := context.Background(), clientViewer(), modViewer()
	marker := "conf" + strings.ReplaceAll(uuid.NewString(), "-", "")[:16]
	in := ndaInput(tagOf())
	in.Description += " " + marker + "-description"
	in.Deliverables = []string{marker + "-deliverable", "Exported assets"}
	in.TargetAudience = marker + "-audience"
	in.NDAExtraTerms = marker + "-extra terms"
	job := e.open(c, in)
	f := e.signed(job)
	cover := ProposalInput{PriceVND: 3_217_000, Days: 17, CoverLetter: strings.Repeat("padding ", 8) + marker + "-cover"}

	pr, err := p.Submit(ctx, f, job, cover)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = p.Withdraw(ctx, f, pr.ID); err != nil {
		t.Fatal(err)
	}
	if _, err = p.Submit(ctx, f, job, cover); err != nil {
		t.Fatal(err)
	}
	if _, err = e.jobs.Close(ctx, m, job, "spam link"); err != nil {
		t.Fatal(err)
	}

	rows := e.outbox(job, "")
	if len(rows) != 4 {
		t.Fatalf("events = %d, want submitted, withdrawn, submitted, closed", len(rows))
	}
	for _, r := range rows {
		for _, k := range []string{"description", "deliverables", "target_audience", "summary", "nda_extra_terms", "cover_letter", "price_vnd", "days", "flags"} {
			if _, ok := r.Fields[k]; ok {
				t.Errorf("%s payload has confidential key %q", r.Key, k)
			}
		}
		if strings.Contains(r.Raw, marker) {
			t.Errorf("%s payload leaks job or proposal text: %s", r.Key, r.Raw)
		}
	}
}
