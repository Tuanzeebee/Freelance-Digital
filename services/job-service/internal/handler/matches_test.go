package handler

import (
	"testing"

	"github.com/google/uuid"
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
