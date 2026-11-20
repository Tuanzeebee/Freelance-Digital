package handler

import (
	"testing"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/usecase"
)

// Decided before any usecase runs: identity, then the job id.
func TestHandler_Matches_AuthAndBadID(t *testing.T) {
	app := newApp(&Handler{})
	for _, path := range []string{"/api/v1/jobs/" + uuid.NewString() + "/matches"} {
		if status, _ := do(t, app, "GET", path, "", nil); status != 401 {
			t.Fatalf("GET %s without identity = %d, want 401", path, status)
		}
	}
	if status, _ := do(t, app, "POST", "/api/v1/jobs/"+uuid.NewString()+"/matches/refresh", "", nil); status != 401 {
		t.Fatalf("refresh without identity = %d, want 401", status)
	}
	hdr := signed(uuid.NewString(), "CLIENT")
	if status, env := do(t, app, "GET", "/api/v1/jobs/not-a-uuid/matches", "", hdr); status != 404 || errCode(env) != "NOT_FOUND" {
		t.Fatalf("bad id = %d %v", status, env)
	}
	if status, _ := do(t, app, "POST", "/api/v1/jobs/not-a-uuid/matches/refresh", "", hdr); status != 404 {
		t.Fatalf("refresh bad id = %d", status)
	}
}

// The match summary on a job card is the owner's only (ADR-058), like the logo.
func TestToView_MatchSummary_OwnerOnly(t *testing.T) {
	owner := uuid.New()
	jv := usecase.JobView{Job: &entity.Job{ID: uuid.New(), ClientID: owner}, Match: &entity.MatchSummary{Status: "ready", Count: 3}}
	if got := toView(&usecase.Viewer{AccountID: owner, Roles: []string{"CLIENT"}}, jv); got.Match == nil || got.Match.Count != 3 {
		t.Fatalf("owner view match = %+v", got.Match)
	}
	if got := toView(&usecase.Viewer{AccountID: uuid.New(), Roles: []string{"FREELANCER"}}, jv); got.Match != nil {
		t.Fatal("another account sees the match summary")
	}
	if got := toView(nil, jv); got.Match != nil {
		t.Fatal("a guest sees the match summary")
	}
}
