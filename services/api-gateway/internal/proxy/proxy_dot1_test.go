package proxy

import (
	"io"
	"net/http/httptest"
	"testing"

	"github.com/gofiber/fiber/v2"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"
)

// Wave 1 routes (spec 2026-10-20-dot1 D18): profile cards on user-service, match scoring on
// ai-service and invitations on job-service, each behind a token.

// accountAuth is the JWT middleware stand-in: the last byte of the bearer value is the account.
func accountAuth(c *fiber.Ctx) error {
	tok := c.Get("Authorization")
	if tok == "" {
		return c.SendStatus(fiber.StatusUnauthorized)
	}
	claims := &goauth.AccessClaims{}
	claims.AccountID[0] = tok[len(tok)-1]
	c.Locals(goauth.LocalClaims, claims)
	return c.Next()
}

func dot1App(t *testing.T) *fiber.App {
	t.Helper()
	user, job, ai := upstream("user"), upstream("job"), upstream("ai")
	t.Cleanup(user.Close)
	t.Cleanup(job.Close)
	t.Cleanup(ai.Close)
	app := fiber.New()
	Register(app, Config{UserServiceURL: user.URL, AssetServiceURL: user.URL, EscrowServiceURL: user.URL,
		DisputeServiceURL: user.URL, JobServiceURL: job.URL, AIServiceURL: ai.URL, RequireAuth: accountAuth, OptionalAuth: optionalAuth})
	return app
}

func call(t *testing.T, app *fiber.App, method, path, token string) (int, string) {
	t.Helper()
	req := httptest.NewRequest(method, path, nil)
	if token != "" {
		req.Header.Set("Authorization", token)
	}
	resp, err := app.Test(req)
	if err != nil {
		t.Fatal(err)
	}
	body, _ := io.ReadAll(resp.Body)
	return resp.StatusCode, string(body)
}

func TestProxy_ProfileCards_RequiresAuthAndLimited(t *testing.T) {
	app := dot1App(t)
	if status, _ := call(t, app, "GET", "/api/v1/profile-cards?ids=x", ""); status != 401 {
		t.Fatalf("no token: %d, want 401", status)
	}
	for i := range 120 {
		if status, body := call(t, app, "GET", "/api/v1/profile-cards?ids=x", "Bearer a"); status != 200 || body != "user" {
			t.Fatalf("call %d: %d %q, want 200 user", i+1, status, body)
		}
	}
	if status, _ := call(t, app, "GET", "/api/v1/profile-cards?ids=x", "Bearer a"); status != 429 {
		t.Fatalf("call 121: %d, want 429", status)
	}
}

func TestProxy_MatchingScore_RoutedAndLimited(t *testing.T) {
	app := dot1App(t)
	if status, _ := call(t, app, "POST", "/api/v1/matching/score", ""); status != 401 {
		t.Fatalf("no token: %d, want 401", status)
	}
	for i := range aiPerMinute {
		if status, body := call(t, app, "POST", "/api/v1/matching/score", "Bearer a"); status != 200 || body != "ai" {
			t.Fatalf("call %d: %d %q, want 200 ai", i+1, status, body)
		}
	}
	if status, _ := call(t, app, "POST", "/api/v1/matching/score", "Bearer a"); status != 429 {
		t.Fatalf("over the limit: %d, want 429", status)
	}
	// the match route keeps its own budget
	if status, body := call(t, app, "POST", "/api/v1/matching/match", "Bearer a"); status != 200 || body != "ai" {
		t.Fatalf("match after score limit: %d %q, want 200 ai", status, body)
	}
}

func TestProxy_MeInvitations_RoutedToJobService(t *testing.T) {
	app := dot1App(t)
	for _, tc := range []struct{ method, path string }{
		{"GET", "/api/v1/me/invitations"},
		{"POST", "/api/v1/me/invitations/7c0a/decline"},
		{"POST", "/api/v1/jobs/7c0a/invitations"},
		{"PUT", "/api/v1/jobs/7c0a/proposals/9d1b/client-status"},
		{"GET", "/api/v1/me/jobs/stats"},
	} {
		if status, _ := call(t, app, tc.method, tc.path, ""); status != 401 {
			t.Errorf("%s %s without token: %d, want 401", tc.method, tc.path, status)
		}
		if status, body := call(t, app, tc.method, tc.path, "Bearer a"); status != 200 || body != "job" {
			t.Errorf("%s %s: %d %q, want 200 job", tc.method, tc.path, status, body)
		}
	}
}

func TestProxy_KYC_ReviewAndSubmitRequireAuth(t *testing.T) {
	app := dot1App(t)
	for _, r := range []struct{ method, path string }{
		{"GET", "/api/v1/admin/kyc"},
		{"GET", "/api/v1/admin/kyc/abc/image?side=front"},
		{"POST", "/api/v1/admin/kyc/abc/review"},
		{"POST", "/api/v1/profiles/me/kyc"},
	} {
		if status, _ := call(t, app, r.method, r.path, ""); status != 401 {
			t.Fatalf("%s %s without a token: %d, want 401", r.method, r.path, status)
		}
		if status, body := call(t, app, r.method, r.path, "Bearer a"); status != 200 || body != "user" {
			t.Fatalf("%s %s: %d %q, want user-service", r.method, r.path, status, body)
		}
	}
}

func TestProxy_KYCSubmit_LimitedPerAccount(t *testing.T) {
	app := dot1App(t)
	for i := range 10 {
		if status, _ := call(t, app, "POST", "/api/v1/profiles/me/kyc", "Bearer a"); status != 200 {
			t.Fatalf("attempt %d: %d, want 200", i+1, status)
		}
	}
	if status, _ := call(t, app, "POST", "/api/v1/profiles/me/kyc", "Bearer a"); status != 429 {
		t.Fatalf("over the limit: %d, want 429", status)
	}
}

// ADR-049: skill proposals and their admin review reach user-service, which checks the permission.
func TestProxy_SkillProposals_RequireAuth(t *testing.T) {
	app := dot1App(t)
	for _, r := range []struct{ method, path string }{
		{"GET", "/api/v1/admin/skills/proposals"},
		{"POST", "/api/v1/admin/skills/abc/review"},
		{"POST", "/api/v1/profiles/me/skills/proposals"},
	} {
		if status, _ := call(t, app, r.method, r.path, ""); status != 401 {
			t.Fatalf("%s %s without a token: %d, want 401", r.method, r.path, status)
		}
		if status, body := call(t, app, r.method, r.path, "Bearer a"); status != 200 || body != "user" {
			t.Fatalf("%s %s: %d %q, want user-service", r.method, r.path, status, body)
		}
	}
}

func TestProxy_SkillProposal_LimitedPerAccount(t *testing.T) {
	app := dot1App(t)
	for i := range 30 {
		if status, _ := call(t, app, "POST", "/api/v1/profiles/me/skills/proposals", "Bearer a"); status != 200 {
			t.Fatalf("attempt %d: %d, want 200", i+1, status)
		}
	}
	if status, _ := call(t, app, "POST", "/api/v1/profiles/me/skills/proposals", "Bearer a"); status != 429 {
		t.Fatalf("over the limit: %d, want 429", status)
	}
}
