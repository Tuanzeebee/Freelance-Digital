package handler

import (
	"fmt"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/usecase"
)

func TestHandler_InviteLimit_429WithDetails(t *testing.T) {
	err := fmt.Errorf("InvitationUsecase.Invite: %w", &usecase.InvitationLimitError{DailyLeft: 1, TotalLeft: 31})
	status, env := do(t, failApp(err), "GET", "/", "", nil)
	details, _ := errBlock(env)["details"].(map[string]any)
	if status != 429 || errCode(env) != "INVITATION_LIMIT" || details["daily_left"] != float64(1) || details["total_left"] != float64(31) {
		t.Fatalf("got %d %v, want 429 INVITATION_LIMIT with daily_left 1, total_left 31", status, env)
	}
}

func TestRegister_InvitationRoutes(t *testing.T) {
	acct, id := uuid.NewString(), uuid.NewString()
	for _, tc := range []struct {
		method, path, roles, wantKey string
		wantLimit                    int
	}{
		{"POST", "/api/v1/jobs/" + id + "/invitations", "CLIENT", "write:acct:" + acct, 30},
		{"GET", "/api/v1/jobs/" + id + "/invitations", "CLIENT", "read:acct:" + acct, 120},
		{"GET", "/api/v1/me/invitations", "FREELANCER", "read:acct:" + acct, 120},
		{"POST", "/api/v1/me/invitations/" + id + "/decline", "FREELANCER", "write:acct:" + acct, 30},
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
			t.Errorf("%s %s: %d key %q limit %d, want 429 %q %d", tc.method, tc.path, resp.StatusCode, lim.key, lim.limit, tc.wantKey, tc.wantLimit)
		}
	}
	app := newApp(New(nil, nil, nil, nil, nil))
	h := signed(acct, "CLIENT")
	for _, tc := range []struct {
		method, path, body string
		status             int
		code               string
	}{
		{"POST", "/api/v1/jobs/nope/invitations", `{}`, 404, "NOT_FOUND"},
		{"POST", "/api/v1/jobs/" + id + "/invitations", `{`, 400, "VALIDATION_ERROR"},
		{"POST", "/api/v1/jobs/" + id + "/invitations", `{"freelancer_ids":["x"]}`, 400, "VALIDATION_ERROR"},
		{"GET", "/api/v1/jobs/nope/invitations", ``, 404, "NOT_FOUND"},
		{"POST", "/api/v1/me/invitations/nope/decline", ``, 404, "NOT_FOUND"},
	} {
		if code, env := do(t, app, tc.method, tc.path, tc.body, h); code != tc.status || errCode(env) != tc.code {
			t.Errorf("%s %s: %d %v, want %d %s", tc.method, tc.path, code, env, tc.status, tc.code)
		}
	}
	for _, p := range []string{"/api/v1/me/invitations", "/api/v1/jobs/" + id + "/invitations"} {
		if code, _ := do(t, app, "GET", p, ``, nil); code != 401 {
			t.Errorf("GET %s without identity: %d, want 401", p, code)
		}
	}
}
