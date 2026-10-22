package handler

import (
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/google/uuid"
)

// Đợt 3 part C routes: a start plan and a progress update on a contract. Decided before any usecase
// runs, so no DB.

func progressPaths(id string) []string {
	return []string{"/api/v1/contracts/" + id + "/start-plan", "/api/v1/contracts/" + id + "/progress"}
}

func TestHandler_ProgressRoutes_RequireIdentity(t *testing.T) {
	app := newApp(New(nil, nil, nil, nil, nil))
	for _, path := range progressPaths(uuid.NewString()) {
		if code, _ := do(t, app, "POST", path, `{}`, nil); code != 401 {
			t.Errorf("POST %s without identity: %d, want 401", path, code)
		}
	}
}

func TestHandler_ProgressRoutes_WriteLimiter(t *testing.T) {
	acct := uuid.NewString()
	for _, path := range progressPaths(uuid.NewString()) {
		lim := &denyAll{}
		req := httptest.NewRequest("POST", path, strings.NewReader(`{}`))
		for k, v := range signed(acct, "FREELANCER") {
			req.Header.Set(k, v)
		}
		resp, err := newApp(New(nil, nil, nil, nil, lim)).Test(req)
		if err != nil {
			t.Fatal(err)
		}
		if resp.StatusCode != 429 || lim.key != "write:acct:"+acct || lim.limit != 30 {
			t.Errorf("%s: %d key %q limit %d, want 429 write 30", path, resp.StatusCode, lim.key, lim.limit)
		}
	}
}

func TestHandler_ProgressRoutes_BadInput(t *testing.T) {
	app := newApp(New(nil, nil, nil, nil, nil))
	hdr := signed(uuid.NewString(), "FREELANCER")
	for _, tc := range []struct {
		path, body string
		status     int
		code       string
	}{
		{"/api/v1/contracts/nope/start-plan", `{}`, 404, "NOT_FOUND"},
		{progressPaths(uuid.NewString())[0], `{`, 400, "VALIDATION_ERROR"},
		{"/api/v1/contracts/nope/progress", `{}`, 404, "NOT_FOUND"},
		{progressPaths(uuid.NewString())[1], `{"note":1}`, 400, "VALIDATION_ERROR"},
	} {
		if code, env := do(t, app, "POST", tc.path, tc.body, hdr); code != tc.status || errCode(env) != tc.code {
			t.Errorf("POST %s %s: %d %v, want %d %s", tc.path, tc.body, code, env, tc.status, tc.code)
		}
	}
}
