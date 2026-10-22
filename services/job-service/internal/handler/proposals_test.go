package handler

import (
	"encoding/json"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/usecase"
)

// A freelancer only ever learns that a proposal was rejected (spec 2026-10-20-dot1 D4): their own
// list has a rejected flag and never the client-side status itself.
func TestHandler_MyProposals_NoClientStatusKey(t *testing.T) {
	v := usecase.Viewer{AccountID: uuid.New(), Roles: []string{"FREELANCER"}}
	at := time.Now()
	rows := []usecase.ProposalWithJob{
		{Proposal: &entity.Proposal{ID: uuid.New(), ClientStatus: "shortlisted", ClientStatusAt: &at}, JobTitle: "a", JobStatus: "open"},
		{Proposal: &entity.Proposal{ID: uuid.New(), ClientStatus: "rejected", ClientStatusAt: &at}, JobTitle: "b", JobStatus: "open"},
	}
	raw, err := json.Marshal(myProposalItems(v, rows))
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(raw), "client_status") {
		t.Fatalf("my proposals JSON leaks the client status: %s", raw)
	}
	var items []map[string]any
	if err := json.Unmarshal(raw, &items); err != nil {
		t.Fatal(err)
	}
	if items[0]["rejected"] != false || items[1]["rejected"] != true || items[0]["job_title"] != "a" {
		t.Fatalf("items = %v", items)
	}
}

// A proposal that ended with a terminated contract says so; a withdrawn one says it was not (ADR-019, owner decision 2).
func TestHandler_MyProposals_EndedByTermination(t *testing.T) {
	v := usecase.Viewer{AccountID: uuid.New(), Roles: []string{"FREELANCER"}}
	rows := []usecase.ProposalWithJob{
		{Proposal: &entity.Proposal{ID: uuid.New(), Status: "withdrawn"}, EndedByTermination: true},
		{Proposal: &entity.Proposal{ID: uuid.New(), Status: "withdrawn"}},
	}
	raw, err := json.Marshal(myProposalItems(v, rows))
	if err != nil {
		t.Fatal(err)
	}
	var items []map[string]any
	if err := json.Unmarshal(raw, &items); err != nil {
		t.Fatal(err)
	}
	if items[0]["ended_by_termination"] != true || items[1]["ended_by_termination"] != false {
		t.Fatalf("items = %s", raw)
	}
}

// Submit and withdraw answer the freelancer with their own proposal: never the client-side status
// (a withdrawal would otherwise reveal a shortlist), flags only for a moderator.
func TestHandler_OwnProposal_NeverCarriesClientStatus(t *testing.T) {
	at := time.Now()
	p := entity.Proposal{ID: uuid.New(), ClientStatus: "shortlisted", ClientStatusAt: &at, Flags: []string{"link"}}
	for _, tc := range []struct {
		roles     []string
		wantFlags bool
	}{{[]string{"FREELANCER"}, false}, {[]string{"FREELANCER", "MODERATOR"}, true}} {
		raw, err := json.Marshal(toOwnProposal(usecase.Viewer{AccountID: uuid.New(), Roles: tc.roles}, p))
		if err != nil {
			t.Fatal(err)
		}
		if strings.Contains(string(raw), "client_status") || strings.Contains(string(raw), `"flags"`) != tc.wantFlags {
			t.Fatalf("roles %v: own proposal JSON = %s", tc.roles, raw)
		}
	}
}

// The owner's view of a job's proposals keeps the client-side status.
func TestHandler_JobProposals_OwnerSeesClientStatus(t *testing.T) {
	v := usecase.Viewer{AccountID: uuid.New(), Roles: []string{"CLIENT"}}
	raw, err := json.Marshal(toProposal(v, entity.Proposal{ClientStatus: "viewed"}))
	if err != nil || !strings.Contains(string(raw), `"client_status":"viewed"`) {
		t.Fatalf("owner proposal JSON = %s, %v", raw, err)
	}
}

func TestRegister_Dot1Routes_RateLimitGroups(t *testing.T) {
	acct, id := uuid.NewString(), uuid.NewString()
	for _, tc := range []struct {
		name, method, path, roles, wantKey string
		wantLimit                          int
	}{
		{"client status has its own triage limit", "PUT", "/api/v1/jobs/" + id + "/proposals/" + id + "/client-status", "CLIENT", "triage:acct:" + acct, 120},
		{"job stats is a read", "GET", "/api/v1/me/jobs/stats", "CLIENT", "read:acct:" + acct, 120},
		{"revisions is a read", "GET", "/api/v1/jobs/" + id + "/revisions", "FREELANCER", "read:acct:" + acct, 120},
		{"reconfirm is a write", "POST", "/api/v1/me/proposals/" + id + "/reconfirm", "FREELANCER", "write:acct:" + acct, 30},
	} {
		lim := &denyAll{}
		req := httptest.NewRequest(tc.method, tc.path, strings.NewReader(`{}`))
		for k, v := range signed(acct, tc.roles) {
			req.Header.Set(k, v)
		}
		resp, err := newApp(New(nil, nil, nil, nil, lim)).Test(req)
		if err != nil {
			t.Fatal(err)
		}
		if resp.StatusCode != 429 || lim.key != tc.wantKey || lim.limit != tc.wantLimit {
			t.Errorf("%s: %d key %q limit %d, want 429 %q %d", tc.name, resp.StatusCode, lim.key, lim.limit, tc.wantKey, tc.wantLimit)
		}
	}
}

func TestRegister_ClientStatus_BadInput(t *testing.T) {
	app := newApp(New(nil, nil, nil, nil, nil))
	h := signed(uuid.NewString(), "CLIENT")
	id := uuid.NewString()
	for _, tc := range []struct {
		path, body string
		status     int
		code       string
	}{
		{"/api/v1/jobs/nope/proposals/" + id + "/client-status", `{}`, 404, "NOT_FOUND"},
		{"/api/v1/jobs/" + id + "/proposals/nope/client-status", `{}`, 404, "NOT_FOUND"},
		{"/api/v1/jobs/" + id + "/proposals/" + id + "/client-status", `{`, 400, "VALIDATION_ERROR"},
	} {
		if code, env := do(t, app, "PUT", tc.path, tc.body, h); code != tc.status || errCode(env) != tc.code {
			t.Errorf("PUT %s: %d %v, want %d %s", tc.path, code, env, tc.status, tc.code)
		}
	}
	if code, _ := do(t, app, "PUT", "/api/v1/jobs/"+id+"/proposals/"+id+"/client-status", `{}`, nil); code != 401 {
		t.Errorf("client-status without identity: %d, want 401", code)
	}
}
