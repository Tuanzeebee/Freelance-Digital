package usecase

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"testing"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/queue"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/repository"
)

// Persisted matching (ADR-058). Routing key spelled out, not taken from the code under test:
// ai-service binds exactly this key.
const keyMatchRequested = "job.match_requested"

func (e *env) matchRow(jobID uuid.UUID) *entity.JobMatches {
	e.t.Helper()
	m, err := repository.NewStore(e.pool).JobMatches(context.Background(), jobID)
	if err != nil {
		e.t.Fatalf("JobMatches: %v", err)
	}
	return m
}

func TestMatch_Publish_RowPendingAndOneRequest(t *testing.T) {
	e := newEnv(t)
	v := clientViewer()
	id := e.open(v, validInput(tagOf()))
	j := e.get(v, id)

	m := e.matchRow(id)
	if m == nil || m.Status != "pending" || m.InputHash != matchInputOf(j).Hash() || m.ResultHash != "" {
		t.Fatalf("row = %+v", m)
	}
	reqs := e.outbox(id, keyMatchRequested)
	if len(reqs) != 1 {
		t.Fatalf("%d match requests, want 1", len(reqs))
	}
	wantKeys(t, reqs[0], "event_id", "schema_version", "job_id", "input_hash", "title", "description",
		"required_skills", "top_k", "occurred_at")
	if reqs[0].Exchange != "fdasmart.events" || reqs[0].Fields["top_k"] != float64(10) ||
		reqs[0].Fields["input_hash"] != m.InputHash || reqs[0].Fields["schema_version"] != float64(1) {
		t.Fatalf("request = %s", reqs[0].Raw)
	}
}

func TestMatch_UpdateDraft_NoRequest(t *testing.T) {
	e := newEnv(t)
	v := clientViewer()
	in := validInput(tagOf())
	id := e.draft(v, in)
	in.Skills = append(in.Skills, "React")
	e.update(v, id, in)
	if m := e.matchRow(id); m != nil {
		t.Fatalf("draft has a match row: %+v", m)
	}
	if n := len(e.outbox(id, keyMatchRequested)); n != 0 {
		t.Fatalf("%d match requests for a draft", n)
	}
}

func TestMatch_UpdateBudgetOnly_NoNewRequest(t *testing.T) {
	e := newEnv(t)
	v := clientViewer()
	in := validInput(tagOf())
	id := e.open(v, in)
	in.BudgetMaxVND = 3_000_000
	e.update(v, id, in)
	if n := len(e.outbox(id, keyMatchRequested)); n != 1 {
		t.Fatalf("%d match requests after a budget edit, want 1", n)
	}
}

func TestMatch_UpdateSkills_NewRequestNewHash(t *testing.T) {
	e := newEnv(t)
	v := clientViewer()
	in := validInput(tagOf())
	id := e.open(v, in)
	before := e.matchRow(id).InputHash
	in.Skills = append(in.Skills, "React")
	e.update(v, id, in)
	m := e.matchRow(id)
	if m.InputHash == before || m.Status != "pending" {
		t.Fatalf("row after skills edit = %+v (before %s)", m, before)
	}
	if n := len(e.outbox(id, keyMatchRequested)); n != 2 {
		t.Fatalf("%d match requests, want 2", n)
	}
}

func TestMatch_UpdateNDADescriptionOnly_NoRequest_NoDescriptionInOutbox(t *testing.T) {
	e := newEnv(t)
	v := clientViewer()
	in := ndaInput(tagOf())
	id := e.open(v, in)
	in.Description = "Confidential: the client is Acme Coffee, launch on 1 March, budget code ZX-42."
	e.update(v, id, in)
	reqs := e.outbox(id, keyMatchRequested)
	if len(reqs) != 1 {
		t.Fatalf("%d match requests after a confidential edit, want 1", len(reqs))
	}
	for _, r := range append(e.outbox(id, ""), reqs...) {
		if strings.Contains(r.Raw, "Acme Coffee") || strings.Contains(r.Raw, "clean landing page") {
			t.Fatalf("%s carries the nda description: %s", r.Key, r.Raw)
		}
	}
	if reqs[0].Fields["description"] != in.Summary {
		t.Fatalf("nda request description = %v, want the summary", reqs[0].Fields["description"])
	}
}

func (e *env) deliverMatched(jobID uuid.UUID, hash, body string) error {
	e.t.Helper()
	msg := `{"schema_version":1,"job_id":"` + jobID.String() + `","input_hash":"` + hash + `",` + body + `}`
	return e.jobs.OnJobMatched(context.Background(), []byte(msg))
}

const twoMatches = `"retrieval_method":"bm25","matches":[{"id":"a","username":"alice","final_score":0.9},{"id":"b","username":"bob","final_score":0.5}]`

func TestMatch_OnJobMatched_CurrentHash_Ready(t *testing.T) {
	e := newEnv(t)
	v := clientViewer()
	id := e.open(v, validInput(tagOf()))
	h := e.matchRow(id).InputHash
	if err := e.deliverMatched(id, h, twoMatches); err != nil {
		t.Fatal(err)
	}
	m := e.matchRow(id)
	var got []map[string]any
	if err := json.Unmarshal(m.Matches, &got); err != nil {
		t.Fatal(err)
	}
	if m.Status != "ready" || m.ResultHash != h || len(got) != 2 || m.MatchedAt == nil || m.RetrievalMethod != "bm25" {
		t.Fatalf("row = %+v", m)
	}
}

func TestMatch_OnJobMatched_OlderHash_Ignored(t *testing.T) {
	e := newEnv(t)
	v := clientViewer()
	in := validInput(tagOf())
	id := e.open(v, in)
	h1 := e.matchRow(id).InputHash
	in.Skills = append(in.Skills, "React")
	e.update(v, id, in)
	h2 := e.matchRow(id).InputHash
	if err := e.deliverMatched(id, h1, twoMatches); err != nil {
		t.Fatal(err)
	}
	if m := e.matchRow(id); m.Status != "pending" || string(m.Matches) != "[]" {
		t.Fatalf("an answer for the old input was stored: %+v", m)
	}
	if err := e.deliverMatched(id, h2, twoMatches); err != nil {
		t.Fatal(err)
	}
	if m := e.matchRow(id); m.Status != "ready" || m.ResultHash != h2 {
		t.Fatalf("current answer not stored: %+v", m)
	}
}

func TestMatch_OnJobMatched_Error_FailedKeepsMatches(t *testing.T) {
	e := newEnv(t)
	v := clientViewer()
	in := validInput(tagOf())
	id := e.open(v, in)
	h1 := e.matchRow(id).InputHash
	if err := e.deliverMatched(id, h1, twoMatches); err != nil {
		t.Fatal(err)
	}
	in.Skills = append(in.Skills, "React")
	e.update(v, id, in)
	h2 := e.matchRow(id).InputHash
	if err := e.deliverMatched(id, h2, `"matches":[],"error":"RuntimeError"`); err != nil {
		t.Fatal(err)
	}
	m := e.matchRow(id)
	var got []map[string]any
	_ = json.Unmarshal(m.Matches, &got)
	if m.Status != "failed" || m.Error != "RuntimeError" || len(got) != 2 || m.ResultHash != h1 {
		t.Fatalf("row = %+v", m)
	}
}

func TestMatch_OnJobMatched_BadPayload_Permanent(t *testing.T) {
	e := newEnv(t)
	for _, body := range []string{`not json`, `{"job_id":"` + uuid.NewString() + `"}`, `{"input_hash":"x"}`} {
		if err := e.jobs.OnJobMatched(context.Background(), []byte(body)); !errors.Is(err, queue.ErrPermanent) {
			t.Fatalf("%s: err = %v, want ErrPermanent", body, err)
		}
	}
}

func TestMatch_Matches_NoRow_None(t *testing.T) {
	e := newEnv(t)
	v := clientViewer()
	id := e.open(v, validInput(tagOf()))
	// a job published before ADR-058 has no row
	if _, err := e.pool.Exec(context.Background(), `DELETE FROM job.job_matches WHERE job_id = $1`, id); err != nil {
		t.Fatal(err)
	}
	mv, err := e.jobs.Matches(context.Background(), v, id)
	if err != nil {
		t.Fatal(err)
	}
	if mv.Status != "none" || string(mv.Matches) != "[]" || mv.Stale || mv.MatchedAt != nil {
		t.Fatalf("view = %+v", mv)
	}
}

func TestMatch_Matches_Edited_Stale(t *testing.T) {
	e := newEnv(t)
	v := clientViewer()
	in := validInput(tagOf())
	id := e.open(v, in)
	if err := e.deliverMatched(id, e.matchRow(id).InputHash, twoMatches); err != nil {
		t.Fatal(err)
	}
	mv, _ := e.jobs.Matches(context.Background(), v, id)
	if mv.Status != "ready" || mv.Stale {
		t.Fatalf("fresh view = %+v", mv)
	}
	in.Skills = append(in.Skills, "React")
	e.update(v, id, in)
	mv, err := e.jobs.Matches(context.Background(), v, id)
	if err != nil {
		t.Fatal(err)
	}
	var got []map[string]any
	_ = json.Unmarshal(mv.Matches, &got)
	if mv.Status != "pending" || !mv.Stale || len(got) != 2 || mv.RetrievalMethod != "bm25" {
		t.Fatalf("edited view = %+v", mv)
	}
}

func TestMatch_NotOwner_NotFound(t *testing.T) {
	e := newEnv(t)
	id := e.open(clientViewer(), validInput(tagOf()))
	other := clientViewer()
	if _, err := e.jobs.Matches(context.Background(), other, id); !errors.Is(err, ErrNotFound) {
		t.Fatalf("Matches by another client: %v", err)
	}
	if _, err := e.jobs.RefreshMatches(context.Background(), other, id); !errors.Is(err, ErrNotFound) {
		t.Fatalf("RefreshMatches by another client: %v", err)
	}
	if _, err := e.jobs.Matches(context.Background(), clientViewer(), uuid.New()); !errors.Is(err, ErrNotFound) {
		t.Fatalf("Matches of a missing job: %v", err)
	}
}

func TestMatch_ClosedJob_ReadableRefresh409(t *testing.T) {
	e := newEnv(t)
	v := clientViewer()
	id := e.open(v, validInput(tagOf()))
	if err := e.deliverMatched(id, e.matchRow(id).InputHash, twoMatches); err != nil {
		t.Fatal(err)
	}
	if _, err := e.jobs.Close(context.Background(), v, id, "hired someone"); err != nil {
		t.Fatal(err)
	}
	if mv, err := e.jobs.Matches(context.Background(), v, id); err != nil || mv.Status != "ready" {
		t.Fatalf("closed job view = %+v, %v", mv, err)
	}
	if _, err := e.jobs.RefreshMatches(context.Background(), v, id); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("refresh of a closed job: %v", err)
	}
}

func TestMatch_Refresh_SameHash_EnqueuesAgain(t *testing.T) {
	e := newEnv(t)
	v := clientViewer()
	id := e.open(v, validInput(tagOf()))
	h := e.matchRow(id).InputHash
	if err := e.deliverMatched(id, h, twoMatches); err != nil {
		t.Fatal(err)
	}
	mv, err := e.jobs.RefreshMatches(context.Background(), v, id)
	if err != nil {
		t.Fatal(err)
	}
	reqs := e.outbox(id, keyMatchRequested)
	if mv.Status != "pending" || mv.Stale || len(reqs) != 2 || reqs[1].Fields["input_hash"] != h {
		t.Fatalf("view = %+v, %d requests", mv, len(reqs))
	}
}

// Manage Jobs shows each job's stored result (count, time) so the client can reopen it (ADR-058).
func TestMatch_ListMine_CarriesMatchSummary(t *testing.T) {
	e := newEnv(t)
	v := clientViewer()
	open := e.open(v, validInput(tagOf()))
	draft := e.draft(v, validInput(tagOf()))
	if err := e.deliverMatched(open, e.matchRow(open).InputHash, twoMatches); err != nil {
		t.Fatal(err)
	}
	p, err := e.jobs.ListMine(context.Background(), v, "", "")
	if err != nil {
		t.Fatal(err)
	}
	got := map[uuid.UUID]*entity.MatchSummary{}
	for _, it := range p.Items {
		got[it.Job.ID] = it.Match
	}
	if m := got[open]; m == nil || m.Status != "ready" || m.Count != 2 || m.MatchedAt == nil {
		t.Fatalf("open job summary = %+v", m)
	}
	if m := got[draft]; m != nil {
		t.Fatalf("draft has a summary: %+v", m)
	}
}

// The public list never carries matching data.
func TestMatch_ListOpen_NoMatchSummary(t *testing.T) {
	e := newEnv(t)
	tag := tagOf()
	id := e.open(clientViewer(), validInput(tag))
	p, err := e.jobs.ListOpen(context.Background(), OpenFilter{Skills: []string{tag}})
	if err != nil {
		t.Fatal(err)
	}
	for _, it := range p.Items {
		if it.Job.ID == id && it.Match != nil {
			t.Fatalf("public list carries a match summary: %+v", it.Match)
		}
	}
}
