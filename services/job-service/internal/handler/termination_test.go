package handler

import (
	"fmt"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/usecase"
)

// Đợt 3 part B routes: terminate, reply, reopen, and copy_from on a new draft. Decided before any
// usecase runs, so no DB.

func TestHandler_TerminationRoutes_RequireIdentity(t *testing.T) {
	app := newApp(New(nil, nil, nil, nil, nil))
	id := uuid.NewString()
	for _, path := range []string{"/api/v1/contracts/" + id + "/terminate", "/api/v1/contracts/" + id + "/termination-response",
		"/api/v1/jobs/" + id + "/reopen"} {
		if code, _ := do(t, app, "POST", path, `{}`, nil); code != 401 {
			t.Errorf("POST %s without identity: %d, want 401", path, code)
		}
	}
}

func TestHandler_TerminationRoutes_WriteLimiter(t *testing.T) {
	acct, id := uuid.NewString(), uuid.NewString()
	for _, tc := range []struct{ path, roles string }{
		{"/api/v1/contracts/" + id + "/terminate", "FREELANCER"},
		{"/api/v1/contracts/" + id + "/termination-response", "CLIENT"},
		{"/api/v1/jobs/" + id + "/reopen", "CLIENT"},
	} {
		lim := &denyAll{}
		req := httptest.NewRequest("POST", tc.path, strings.NewReader(`{}`))
		for k, v := range signed(acct, tc.roles) {
			req.Header.Set(k, v)
		}
		resp, err := newApp(New(nil, nil, nil, nil, lim)).Test(req)
		if err != nil {
			t.Fatal(err)
		}
		if resp.StatusCode != 429 || lim.key != "write:acct:"+acct || lim.limit != 30 {
			t.Errorf("%s: %d key %q limit %d, want 429 write 30", tc.path, resp.StatusCode, lim.key, lim.limit)
		}
	}
}

func TestHandler_TerminationRoutes_BadInput(t *testing.T) {
	app := newApp(New(nil, nil, nil, nil, nil))
	hdr := signed(uuid.NewString(), "CLIENT")
	id := uuid.NewString()
	for _, tc := range []struct {
		path, body string
		status     int
		code       string
	}{
		{"/api/v1/contracts/nope/terminate", `{}`, 404, "NOT_FOUND"},
		{"/api/v1/contracts/" + id + "/terminate", `{`, 400, "VALIDATION_ERROR"},
		{"/api/v1/contracts/nope/termination-response", `{}`, 404, "NOT_FOUND"},
		{"/api/v1/contracts/" + id + "/termination-response", `{`, 400, "VALIDATION_ERROR"},
		{"/api/v1/jobs/nope/reopen", `{}`, 404, "NOT_FOUND"},
		{"/api/v1/jobs/" + id + "/reopen", `{`, 400, "VALIDATION_ERROR"},
		{"/api/v1/jobs/" + id + "/contracts", `{"proposal_id":"` + id + `","copy_from":{"contract_id":"nope"}}`, 400, "VALIDATION_ERROR"},
		{"/api/v1/jobs/" + id + "/contracts", `{"proposal_id":"` + id + `","copy_from":{"contract_id":"` + id + `","milestone_seqs":"1"}}`, 400, "VALIDATION_ERROR"},
	} {
		if code, env := do(t, app, "POST", tc.path, tc.body, hdr); code != tc.status || errCode(env) != tc.code {
			t.Errorf("POST %s %s: %d %v, want %d %s", tc.path, tc.body, code, env, tc.status, tc.code)
		}
	}
}

func TestHandler_TerminationErrors_MapToCodes(t *testing.T) {
	for _, tc := range []struct {
		err    error
		status int
		code   string
	}{
		{usecase.ErrAlreadyResponded, 409, "ALREADY_RESPONDED"},
		{usecase.ErrTerminatedOnJob, 409, "TERMINATED_ON_JOB"},
		{usecase.ErrBoardLocked, 409, "BOARD_LOCKED"},
	} {
		status, env := do(t, failApp(fmt.Errorf("ContractUsecase.Terminate: %w", tc.err)), "GET", "/", "", nil)
		if status != tc.status || errCode(env) != tc.code {
			t.Errorf("%v: got %d %v, want %d %s", tc.err, status, env, tc.status, tc.code)
		}
	}
}
