package usecase

import (
	"context"
	"strings"
	"testing"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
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
