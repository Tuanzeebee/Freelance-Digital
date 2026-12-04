package proxy

import (
	"bytes"
	"io"
	"log"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"

	"github.com/gofiber/fiber/v2"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"
)

// upstream echoes its name so the test can see which service got the call.
func upstream(name string) *httptest.Server {
	return httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_, _ = io.WriteString(w, name)
	}))
}

// requireAuth rejects requests without an Authorization header, like the
// real JWT middleware; optionalAuth always passes.
func requireAuth(c *fiber.Ctx) error {
	if c.Get("Authorization") == "" {
		return c.SendStatus(fiber.StatusUnauthorized)
	}
	return c.Next()
}

func optionalAuth(c *fiber.Ctx) error { return c.Next() }

func TestRegister_RoutesAssetPathsToAssetService(t *testing.T) {
	user, asset := upstream("user"), upstream("asset")
	defer user.Close()
	defer asset.Close()

	app := fiber.New()
	Register(app, Config{
		UserServiceURL: user.URL, AssetServiceURL: asset.URL,
		RequireAuth: requireAuth, OptionalAuth: optionalAuth,
	})

	cases := []struct {
		method, path string
		authed       bool
		wantStatus   int
		wantBody     string
	}{
		{"GET", "/api/v1/assets", false, 200, "asset"},
		{"GET", "/api/v1/assets/search?q=react", false, 200, "asset"},
		{"GET", "/api/v1/assets/123", false, 200, "asset"},
		{"GET", "/api/v1/categories", false, 200, "asset"},
		{"POST", "/api/v1/assets/123/track", false, 200, "asset"},
		// PE-1 Part C: guests open a preview session; the 15-minute key in ?s= opens the pages.
		{"POST", "/api/v1/assets/123/preview-sessions", false, 200, "asset"},
		// PE-2 Part B: interactive site sessions are for signed-in accounts only.
		{"POST", "/api/v1/assets/123/previews/456/site-session", false, 401, ""},
		{"POST", "/api/v1/assets/123/previews/456/site-session", true, 200, "asset"},
		{"GET", "/api/v1/assets/123/previews/456/pages/1/lg?s=k", false, 200, "asset"},
		{"POST", "/api/v1/assets/123/previews", false, 401, ""},
		{"POST", "/api/v1/assets/123/previews/456/publish", false, 401, ""},
		{"POST", "/api/v1/moderation/assets/123/previews/456/disable", false, 401, ""},
		{"POST", "/api/v1/moderation/assets/123/previews/456/disable", true, 200, "asset"},
		{"POST", "/api/v1/assets", false, 401, ""},
		{"POST", "/api/v1/assets", true, 200, "asset"},
		{"PATCH", "/api/v1/assets/123", false, 401, ""},
		{"PATCH", "/api/v1/assets/123", true, 200, "asset"},
		{"GET", "/api/v1/me/assets", false, 401, ""},
		{"GET", "/api/v1/me/assets", true, 200, "asset"},
		{"GET", "/api/v1/me/cart", false, 401, ""},
		{"GET", "/api/v1/me/cart", true, 200, "asset"},
		{"POST", "/api/v1/me/cart", true, 200, "asset"},
		{"DELETE", "/api/v1/me/cart/123", true, 200, "asset"},
		{"GET", "/api/v1/downloads/tok", false, 200, "asset"},
		{"GET", "/api/v1/me", true, 200, "user"},
		{"GET", "/api/v1/wallets", true, 200, "user"},
	}
	for _, tc := range cases {
		req := httptest.NewRequest(tc.method, tc.path, nil)
		if tc.authed {
			req.Header.Set("Authorization", "Bearer x")
		}
		resp, err := app.Test(req)
		if err != nil {
			t.Fatalf("%s %s: %v", tc.method, tc.path, err)
		}
		body, _ := io.ReadAll(resp.Body)
		if resp.StatusCode != tc.wantStatus || (tc.wantBody != "" && string(body) != tc.wantBody) {
			t.Errorf("%s %s authed=%v: got %d %q, want %d %q",
				tc.method, tc.path, tc.authed, resp.StatusCode, body, tc.wantStatus, tc.wantBody)
		}
	}
}

func TestForward_OverwritesClientForwardedFor(t *testing.T) {
	echo := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = io.WriteString(w, r.Header.Get("X-Forwarded-For"))
	}))
	defer echo.Close()
	app := fiber.New()
	app.Get("/x", forward(echo.URL))

	req := httptest.NewRequest("GET", "/x", nil)
	req.Header.Set("X-Forwarded-For", "6.6.6.6") // spoof attempt
	resp, err := app.Test(req)
	if err != nil {
		t.Fatal(err)
	}
	body, _ := io.ReadAll(resp.Body)
	if string(body) == "6.6.6.6" || string(body) == "" {
		t.Fatalf("X-Forwarded-For must be the gateway-observed client IP, got %q", body)
	}
}

func TestRegister_RoutesEscrowPathsToEscrowService(t *testing.T) {
	user, asset, escrow := upstream("user"), upstream("asset"), upstream("escrow")
	defer user.Close()
	defer asset.Close()
	defer escrow.Close()

	app := fiber.New()
	Register(app, Config{
		UserServiceURL: user.URL, AssetServiceURL: asset.URL, EscrowServiceURL: escrow.URL,
		RequireAuth: requireAuth, OptionalAuth: optionalAuth,
	})

	cases := []struct {
		method, path string
		authed       bool
		wantStatus   int
		wantBody     string
	}{
		// provider webhook: no JWT, the provider signature is checked downstream
		{"POST", "/api/v1/payments/webhook/sandbox", false, 200, "escrow"},
		{"POST", "/api/v1/payments/webhook/sepay", false, 200, "escrow"},
		{"GET", "/api/v1/orders/123/proof", false, 200, "escrow"},
		{"POST", "/api/v1/sandbox/topups/123/confirm", false, 200, "escrow"},
		{"POST", "/api/v1/sandbox/topups/123/preview", false, 200, "escrow"},
		{"POST", "/api/v1/wallet/topups", false, 401, ""},
		{"POST", "/api/v1/wallet/topups", true, 200, "escrow"},
		{"GET", "/api/v1/wallet/topups/123", true, 200, "escrow"},
		{"GET", "/api/v1/me/wallet/activity", false, 401, ""},
		{"GET", "/api/v1/me/wallet/activity", true, 200, "escrow"},
		{"POST", "/api/v1/orders/123/proof", false, 401, ""},
		{"POST", "/api/v1/orders", false, 401, ""},
		{"POST", "/api/v1/orders", true, 200, "escrow"},
		{"GET", "/api/v1/orders/123", true, 200, "escrow"},
		{"POST", "/api/v1/orders/123/chain-submission", true, 200, "escrow"},
		{"GET", "/api/v1/me/orders", true, 200, "escrow"},
		{"GET", "/api/v1/me/escrow-summary", true, 200, "escrow"},
		{"GET", "/api/v1/me/escrow-stats", true, 200, "escrow"},
		{"GET", "/api/v1/me/escrow-stats", false, 401, ""},
		{"POST", "/api/v1/me/payout-accounts", true, 200, "escrow"},
		{"GET", "/api/v1/admin/payments/unmatched", true, 200, "escrow"},
		{"POST", "/api/v1/admin/refunds/1/mark-executed", true, 200, "escrow"},
		{"GET", "/api/v1/admin/refunds", true, 200, "escrow"},
		{"GET", "/api/v1/admin/payouts", true, 200, "escrow"},
		{"GET", "/api/v1/admin/payouts/1/instructions", true, 200, "escrow"},
		{"GET", "/api/v1/admin/provider-commands", true, 200, "escrow"},
		{"POST", "/api/v1/admin/provider-commands/1/resolution/approve", true, 200, "escrow"},
		{"GET", "/api/v1/admin/provider-commands", false, 401, ""},
		{"DELETE", "/api/v1/me/payout-accounts/1", true, 200, "escrow"},
		{"POST", "/api/v1/admin/orders/1/clawback", true, 200, "escrow"},
		{"POST", "/api/v1/admin/orders/1/resolve", true, 200, "escrow"},
		{"POST", "/api/v1/dev/simulate-payment", false, 401, ""},
		{"POST", "/api/v1/dev/simulate-payment", true, 200, "escrow"},
		// neighbours stay where they were
		{"GET", "/api/v1/admin/rbac/roles", true, 200, "user"},
		{"GET", "/api/v1/me/assets", true, 200, "asset"},
		{"GET", "/api/v1/me", true, 200, "user"},
	}
	for _, tc := range cases {
		req := httptest.NewRequest(tc.method, tc.path, nil)
		if tc.authed {
			req.Header.Set("Authorization", "Bearer x")
		}
		resp, err := app.Test(req)
		if err != nil {
			t.Fatalf("%s %s: %v", tc.method, tc.path, err)
		}
		body, _ := io.ReadAll(resp.Body)
		if resp.StatusCode != tc.wantStatus || (tc.wantBody != "" && string(body) != tc.wantBody) {
			t.Errorf("%s %s authed=%v: got %d %q, want %d %q",
				tc.method, tc.path, tc.authed, resp.StatusCode, body, tc.wantStatus, tc.wantBody)
		}
	}
}

func TestRegister_RoutesCasePathsToDisputeService(t *testing.T) {
	user, dispute := upstream("user"), upstream("dispute")
	defer user.Close()
	defer dispute.Close()

	app := fiber.New()
	Register(app, Config{UserServiceURL: user.URL, AssetServiceURL: user.URL, EscrowServiceURL: user.URL,
		DisputeServiceURL: dispute.URL, RequireAuth: requireAuth, OptionalAuth: optionalAuth})

	for _, tc := range []struct {
		method, path string
		authed       bool
		wantStatus   int
		wantBody     string
	}{
		{"GET", "/api/v1/me/cases", false, 401, ""},
		{"GET", "/api/v1/me/cases?order_id=1", true, 200, "dispute"},
		{"GET", "/api/v1/cases/DSP-2026-000001", false, 401, ""},
		{"GET", "/api/v1/cases/DSP-2026-000001", true, 200, "dispute"},
		{"GET", "/api/v1/cases/DSP-2026-000001/proof", false, 200, "dispute"},
		{"GET", "/api/v1/cases/DSP-2026-000001/timeline", false, 401, ""},
		{"POST", "/api/v1/cases/DSP-2026-000001/proof", false, 401, ""},
		{"POST", "/api/v1/cases/DSP-2026-000001/seller-response", true, 200, "dispute"},
		{"POST", "/api/v1/cases/DSP-2026-000001/evidence/1/complete", true, 200, "dispute"},
		{"GET", "/api/v1/staff/queue", false, 401, ""},
		{"POST", "/api/v1/staff/cases/DSP-2026-000001/decide", true, 200, "dispute"},
		{"GET", "/api/v1/evidence-links/abc.def", false, 200, "dispute"},
		{"POST", "/api/v1/evidence-links/abc.def", false, 401, ""},
		// violation reports: guests too; the rest of /assets/* stays on asset-service
		{"POST", "/api/v1/assets/7c0a/reports", false, 200, "dispute"},
		{"POST", "/api/v1/assets/7c0a/reports", true, 200, "dispute"},
		{"POST", "/api/v1/reports/verify-email", false, 200, "dispute"},
		{"POST", "/api/v1/assets/7c0a/list", false, 401, ""},
		{"POST", "/api/v1/assets/7c0a/list", true, 200, "user"},
		{"GET", "/api/v1/assets/7c0a/reports", false, 200, "user"},
		{"GET", "/api/v1/me", true, 200, "user"},
	} {
		req := httptest.NewRequest(tc.method, tc.path, nil)
		if tc.authed {
			req.Header.Set("Authorization", "Bearer x")
		}
		resp, err := app.Test(req)
		if err != nil {
			t.Fatalf("%s %s: %v", tc.method, tc.path, err)
		}
		body, _ := io.ReadAll(resp.Body)
		if resp.StatusCode != tc.wantStatus || (tc.wantBody != "" && string(body) != tc.wantBody) {
			t.Errorf("%s %s authed=%v: got %d %q, want %d %q",
				tc.method, tc.path, tc.authed, resp.StatusCode, body, tc.wantStatus, tc.wantBody)
		}
	}
}

func TestRegister_JobRoutes_ForwardToJobService(t *testing.T) {
	user, job := upstream("user"), upstream("job")
	defer user.Close()
	defer job.Close()

	app := fiber.New()
	Register(app, Config{UserServiceURL: user.URL, AssetServiceURL: user.URL, EscrowServiceURL: user.URL,
		DisputeServiceURL: user.URL, JobServiceURL: job.URL, RequireAuth: requireAuth, OptionalAuth: optionalAuth})

	for _, tc := range []struct {
		method, path string
		authed       bool
		wantStatus   int
		wantBody     string
	}{
		// public browse: guests too
		{"GET", "/api/v1/jobs", false, 200, "job"},
		{"GET", "/api/v1/jobs?category=design&skills=figma,ui", false, 200, "job"},
		{"GET", "/api/v1/jobs/7c0a", false, 200, "job"},
		// everything else needs a token before it reaches job-service, file downloads
		// included (ruling 40: any signed-in account)
		{"GET", "/api/v1/jobs/7c0a/attachments/9d1b/content", false, 401, ""},
		{"GET", "/api/v1/jobs/7c0a/attachments/9d1b/content", true, 200, "job"},
		{"POST", "/api/v1/jobs", false, 401, ""},
		{"POST", "/api/v1/jobs", true, 200, "job"},
		{"PUT", "/api/v1/jobs/7c0a", false, 401, ""},
		{"PUT", "/api/v1/jobs/7c0a", true, 200, "job"},
		{"POST", "/api/v1/jobs/7c0a/publish", true, 200, "job"},
		{"DELETE", "/api/v1/jobs/7c0a", false, 401, ""},
		{"POST", "/api/v1/jobs/7c0a/attachments", false, 401, ""},
		{"POST", "/api/v1/jobs/7c0a/attachments/9d1b/complete", true, 200, "job"},
		{"DELETE", "/api/v1/jobs/7c0a/attachments/9d1b", true, 200, "job"},
		{"POST", "/api/v1/jobs/7c0a/attachments/9d1b/content", false, 401, ""},
		{"GET", "/api/v1/jobs/7c0a/proposals", false, 401, ""},
		{"GET", "/api/v1/jobs/7c0a/proposals", true, 200, "job"},
		// NDA text, acceptance and access log: a guest hits the 401 here, so the web can prompt a sign-in
		{"GET", "/api/v1/jobs/7c0a/nda", false, 401, ""},
		{"GET", "/api/v1/jobs/7c0a/nda", true, 200, "job"},
		{"POST", "/api/v1/jobs/7c0a/nda/accept", false, 401, ""},
		{"POST", "/api/v1/jobs/7c0a/nda/accept", true, 200, "job"},
		{"GET", "/api/v1/jobs/7c0a/access-log", false, 401, ""},
		{"GET", "/api/v1/jobs/7c0a/access-log", true, 200, "job"},
		// ADR-014: the NDA file and NDA versions; nda-templates reads like a job id here
		// (guest passes, job-service asks for the identity)
		{"GET", "/api/v1/jobs/7c0a/nda/file", false, 401, ""},
		{"GET", "/api/v1/jobs/7c0a/nda/file?version=1", true, 200, "job"},
		{"POST", "/api/v1/jobs/7c0a/nda/versions/preview", false, 401, ""},
		{"POST", "/api/v1/jobs/7c0a/nda/versions/preview", true, 200, "job"},
		{"POST", "/api/v1/jobs/7c0a/nda/versions", false, 401, ""},
		{"POST", "/api/v1/jobs/7c0a/nda/versions", true, 200, "job"},
		{"GET", "/api/v1/jobs/nda-templates", true, 200, "job"},
		{"GET", "/api/v1/me/jobs", false, 401, ""},
		{"GET", "/api/v1/me/jobs", true, 200, "job"},
		{"GET", "/api/v1/me/proposals", true, 200, "job"},
		{"GET", "/api/v1/me/job-stats", true, 200, "job"},
		{"GET", "/api/v1/me/job-stats", false, 401, ""},
		{"GET", "/api/v1/moderation/jobs", false, 401, ""},
		{"GET", "/api/v1/moderation/jobs", true, 200, "job"},
		{"POST", "/api/v1/moderation/jobs/7c0a/close", true, 200, "job"},
		// wave 2 contracts: everything needs a token except the public proof (hashes only)
		{"POST", "/api/v1/jobs/7c0a/contracts", false, 401, ""},
		{"POST", "/api/v1/jobs/7c0a/contracts", true, 200, "job"},
		{"GET", "/api/v1/contracts/5e2f", false, 401, ""},
		{"GET", "/api/v1/contracts/5e2f", true, 200, "job"},
		{"POST", "/api/v1/contracts/5e2f/sign", false, 401, ""},
		{"POST", "/api/v1/contracts/5e2f/sign", true, 200, "job"},
		{"PUT", "/api/v1/contracts/5e2f/party", true, 200, "job"},
		{"GET", "/api/v1/contracts/5e2f/proof", false, 200, "job"},
		{"POST", "/api/v1/contracts/5e2f/proof", false, 401, ""},
		{"GET", "/api/v1/me/contracts", false, 401, ""},
		{"GET", "/api/v1/me/contracts?role=client", true, 200, "job"},
		// wave 2 part B: task boards sit under /contracts/*, nested paths included
		{"GET", "/api/v1/contracts/5e2f/board", false, 401, ""},
		{"GET", "/api/v1/contracts/5e2f/board", true, 200, "job"},
		{"POST", "/api/v1/contracts/5e2f/board/cards/9a1b/move", false, 401, ""},
		{"POST", "/api/v1/contracts/5e2f/board/cards/9a1b/move", true, 200, "job"},
		{"DELETE", "/api/v1/contracts/5e2f/board/columns/3c4d", true, 200, "job"},
		// the rest of the API stays where it was
		{"GET", "/api/v1/me", true, 200, "user"},
	} {
		req := httptest.NewRequest(tc.method, tc.path, nil)
		if tc.authed {
			req.Header.Set("Authorization", "Bearer x")
		}
		resp, err := app.Test(req)
		if err != nil {
			t.Fatalf("%s %s: %v", tc.method, tc.path, err)
		}
		body, _ := io.ReadAll(resp.Body)
		if resp.StatusCode != tc.wantStatus || (tc.wantBody != "" && string(body) != tc.wantBody) {
			t.Errorf("%s %s authed=%v: got %d %q, want %d %q",
				tc.method, tc.path, tc.authed, resp.StatusCode, body, tc.wantStatus, tc.wantBody)
		}
	}
}

// A job card's logo is an <img>, which sends no token (ADR-035 D8); only GET is public.
func TestProxy_JobLogo_NoAuthRequired(t *testing.T) {
	user, job := upstream("user"), upstream("job")
	defer user.Close()
	defer job.Close()
	app := fiber.New()
	Register(app, Config{UserServiceURL: user.URL, AssetServiceURL: user.URL, EscrowServiceURL: user.URL,
		DisputeServiceURL: user.URL, JobServiceURL: job.URL, RequireAuth: requireAuth, OptionalAuth: optionalAuth})
	for _, tc := range []struct {
		method string
		authed bool
		want   int
	}{{"GET", false, 200}, {"GET", true, 200}, {"POST", false, 401}, {"DELETE", false, 401}} {
		req := httptest.NewRequest(tc.method, "/api/v1/jobs/7c0a/logo", nil)
		if tc.authed {
			req.Header.Set("Authorization", "Bearer x")
		}
		resp, err := app.Test(req)
		if err != nil {
			t.Fatal(err)
		}
		body, _ := io.ReadAll(resp.Body)
		if resp.StatusCode != tc.want || (tc.want == 200 && string(body) != "job") {
			t.Errorf("%s logo authed=%v: %d %q, want %d", tc.method, tc.authed, resp.StatusCode, body, tc.want)
		}
	}
}

func TestRegister_MatchingOnlyMatchRoute(t *testing.T) {
	user, ai := upstream("user"), upstream("ai")
	defer user.Close()
	defer ai.Close()

	app := fiber.New()
	Register(app, Config{UserServiceURL: user.URL, AssetServiceURL: user.URL, EscrowServiceURL: user.URL,
		DisputeServiceURL: user.URL, JobServiceURL: user.URL, AIServiceURL: ai.URL,
		RequireAuth: requireAuth, OptionalAuth: optionalAuth})

	for _, tc := range []struct {
		method, path string
		authed       bool
		wantStatus   int
		wantBody     string
	}{
		{"POST", "/api/v1/matching/match", true, 200, "ai"},
		{"POST", "/api/v1/matching/match", false, 401, ""},
		// ai-service has no auth: nothing else under /matching may reach it
		{"POST", "/api/v1/matching/freelancer/register", true, 200, "user"},
		{"POST", "/api/v1/matching/freelancer/register", false, 401, ""},
		{"GET", "/api/v1/matching/health", true, 200, "user"},
		{"POST", "/api/v1/pricing/job-budget", true, 200, "ai"},
		{"POST", "/api/v1/pricing/job-budget", false, 401, ""},
		{"POST", "/api/v1/pricing/suggest-price", true, 200, "user"},
		{"POST", "/api/v1/ai/job-import/extract", true, 200, "ai"}, // ADR-059
		{"POST", "/api/v1/ai/job-import/extract", false, 401, ""},
		{"GET", "/api/v1/ai/job-import/extract", true, 200, "user"},
	} {
		req := httptest.NewRequest(tc.method, tc.path, nil)
		if tc.authed {
			req.Header.Set("Authorization", "Bearer x")
		}
		resp, err := app.Test(req)
		if err != nil {
			t.Fatalf("%s %s: %v", tc.method, tc.path, err)
		}
		body, _ := io.ReadAll(resp.Body)
		if resp.StatusCode != tc.wantStatus || (tc.wantBody != "" && string(body) != tc.wantBody) {
			t.Errorf("%s %s authed=%v: got %d %q, want %d %q",
				tc.method, tc.path, tc.authed, resp.StatusCode, body, tc.wantStatus, tc.wantBody)
		}
	}
}

// notifRoutes sends each request through a fresh Register with user and notification upstreams.
func notifRoutes(t *testing.T, cases []struct {
	method, path string
	authed       bool
	wantStatus   int
	wantBody     string
}) {
	t.Helper()
	user, notif := upstream("user"), upstream("notification")
	defer user.Close()
	defer notif.Close()

	app := fiber.New()
	Register(app, Config{UserServiceURL: user.URL, AssetServiceURL: user.URL, EscrowServiceURL: user.URL,
		DisputeServiceURL: user.URL, JobServiceURL: user.URL, AIServiceURL: user.URL, NotificationServiceURL: notif.URL,
		RequireAuth: requireAuth, OptionalAuth: optionalAuth})

	for _, tc := range cases {
		req := httptest.NewRequest(tc.method, tc.path, nil)
		if tc.authed {
			req.Header.Set("Authorization", "Bearer x")
		}
		resp, err := app.Test(req)
		if err != nil {
			t.Fatalf("%s %s: %v", tc.method, tc.path, err)
		}
		body, _ := io.ReadAll(resp.Body)
		if resp.StatusCode != tc.wantStatus || (tc.wantBody != "" && string(body) != tc.wantBody) {
			t.Errorf("%s %s authed=%v: got %d %q, want %d %q",
				tc.method, tc.path, tc.authed, resp.StatusCode, body, tc.wantStatus, tc.wantBody)
		}
	}
}

func TestRegister_NotificationRoutes_RequireAuthAndForward(t *testing.T) {
	notifRoutes(t, []struct {
		method, path string
		authed       bool
		wantStatus   int
		wantBody     string
	}{
		{"GET", "/api/v1/me/notifications", false, 401, ""},
		{"GET", "/api/v1/me/notifications?limit=20&cursor=abc", true, 200, "notification"},
		{"POST", "/api/v1/me/notifications/read-all", false, 401, ""},
		{"POST", "/api/v1/me/notifications/read-all", true, 200, "notification"},
		{"POST", "/api/v1/me/notifications/7c0a/read", false, 401, ""},
		{"POST", "/api/v1/me/notifications/7c0a/read", true, 200, "notification"},
	})
}

func TestRegister_NotificationRoutes_NotShadowedByUserCatchAll(t *testing.T) {
	notifRoutes(t, []struct {
		method, path string
		authed       bool
		wantStatus   int
		wantBody     string
	}{
		{"GET", "/api/v1/me/notifications", true, 200, "notification"},
		{"POST", "/api/v1/me/notifications/7c0a/read", true, 200, "notification"},
		// neighbours under /me stay on user-service
		{"GET", "/api/v1/me", true, 200, "user"},
		{"GET", "/api/v1/me/notification-settings", true, 200, "user"},
	})
}

// /matching/match costs ai-service up to ~1s of CPU (VI translation), so it is
// limited per account: one over aiPerMinute is 429, another account still passes.
func TestRegister_MatchingLimitedPerAccount(t *testing.T) {
	user, ai := upstream("user"), upstream("ai")
	defer user.Close()
	defer ai.Close()

	// Like the real JWT middleware: the last byte of the bearer value stands in for the account.
	auth := func(c *fiber.Ctx) error {
		tok := c.Get("Authorization")
		if tok == "" {
			return c.SendStatus(fiber.StatusUnauthorized)
		}
		claims := &goauth.AccessClaims{}
		claims.AccountID[0] = tok[len(tok)-1]
		c.Locals(goauth.LocalClaims, claims)
		return c.Next()
	}
	app := fiber.New()
	Register(app, Config{UserServiceURL: user.URL, AssetServiceURL: user.URL, EscrowServiceURL: user.URL,
		DisputeServiceURL: user.URL, JobServiceURL: user.URL, AIServiceURL: ai.URL, RequireAuth: auth, OptionalAuth: optionalAuth})

	call := func(token string) (int, string) {
		req := httptest.NewRequest("POST", "/api/v1/matching/match", nil)
		req.Header.Set("Authorization", token)
		resp, err := app.Test(req)
		if err != nil {
			t.Fatal(err)
		}
		body, _ := io.ReadAll(resp.Body)
		return resp.StatusCode, string(body)
	}
	for i := range aiPerMinute {
		if status, _ := call("Bearer a"); status != 200 {
			t.Fatalf("call %d: %d, want 200", i+1, status)
		}
	}
	if status, body := call("Bearer a"); status != 429 || !strings.Contains(body, `"RATE_LIMITED"`) {
		t.Fatalf("over the limit: %d %s, want 429 RATE_LIMITED", status, body)
	}
	if status, _ := call("Bearer b"); status != 200 {
		t.Fatalf("another account: %d, want 200", status)
	}
}

func TestRegister_BillingRoutes_ForwardToBillingService(t *testing.T) {
	user, billing := upstream("user"), upstream("billing")
	defer user.Close()
	defer billing.Close()

	app := fiber.New()
	Register(app, Config{UserServiceURL: user.URL, AssetServiceURL: user.URL, EscrowServiceURL: user.URL,
		DisputeServiceURL: user.URL, JobServiceURL: user.URL, BillingServiceURL: billing.URL,
		RequireAuth: requireAuth, OptionalAuth: optionalAuth})

	for _, tc := range []struct {
		method, path string
		authed       bool
		wantStatus   int
		wantBody     string
	}{
		// the pricing page is public
		{"GET", "/api/v1/billing/plans", false, 200, "billing"},
		// Stripe calls the webhook without a token; billing-service checks its signature (ADR-048 Part C)
		{"POST", "/api/v1/billing/webhook/stripe", false, 200, "billing"},
		// everything else needs a token
		{"GET", "/api/v1/billing/me", false, 401, ""},
		{"GET", "/api/v1/billing/me", true, 200, "billing"},
		{"GET", "/api/v1/billing/stats", true, 200, "billing"},
		{"GET", "/api/v1/billing/stats", false, 401, ""},
		{"GET", "/api/v1/billing/credits/transactions", true, 200, "billing"},
		{"POST", "/api/v1/billing/checkout", false, 401, ""},
		{"POST", "/api/v1/billing/checkout", true, 200, "billing"},
		{"POST", "/api/v1/billing/ai/generations", false, 401, ""},
		{"POST", "/api/v1/billing/ai/generations", true, 200, "billing"},
		// billing paths never fall through to user-service
		{"GET", "/api/v1/billing", true, 200, "billing"},
	} {
		req := httptest.NewRequest(tc.method, tc.path, nil)
		if tc.authed {
			req.Header.Set("Authorization", "Bearer x")
		}
		resp, err := app.Test(req, 5000)
		if err != nil {
			t.Fatal(err)
		}
		got, _ := io.ReadAll(resp.Body)
		if resp.StatusCode != tc.wantStatus || (tc.wantBody != "" && string(got) != tc.wantBody) {
			t.Errorf("%s %s authed=%v: %d %q, want %d %q", tc.method, tc.path, tc.authed, resp.StatusCode, got, tc.wantStatus, tc.wantBody)
		}
	}
}

func TestRegister_BillingGenerations_RateLimited10PerMinute(t *testing.T) {
	billing := upstream("billing")
	defer billing.Close()
	app := fiber.New()
	Register(app, Config{UserServiceURL: billing.URL, AssetServiceURL: billing.URL, EscrowServiceURL: billing.URL,
		DisputeServiceURL: billing.URL, JobServiceURL: billing.URL, BillingServiceURL: billing.URL,
		RequireAuth: requireAuth, OptionalAuth: optionalAuth})
	codes := map[int]int{}
	for i := 0; i < 11; i++ {
		req := httptest.NewRequest("POST", "/api/v1/billing/ai/generations", nil)
		req.Header.Set("Authorization", "Bearer x")
		resp, err := app.Test(req, 5000)
		if err != nil {
			t.Fatal(err)
		}
		codes[resp.StatusCode]++
	}
	if codes[200] != 10 || codes[429] != 1 {
		t.Fatalf("codes = %v, want 10x200 + 1x429", codes)
	}
}

// D-17 C-7: guests opening preview sessions are limited at the gateway too (asset-service also limits).
func TestRegister_PreviewSessions_GuestLimited30PerMinute(t *testing.T) {
	asset := upstream("asset")
	defer asset.Close()
	app := fiber.New()
	Register(app, Config{AssetServiceURL: asset.URL, RequireAuth: requireAuth, OptionalAuth: optionalAuth})
	for i := 1; i <= 31; i++ {
		resp, err := app.Test(httptest.NewRequest("POST", "/api/v1/assets/123/preview-sessions", nil))
		if err != nil {
			t.Fatal(err)
		}
		if want := map[bool]int{true: 200, false: 429}[i <= 30]; resp.StatusCode != want {
			t.Fatalf("call %d = %d, want %d", i, resp.StatusCode, want)
		}
	}
}

// Preview keys, download tokens and other bearer secrets travel in URLs. The gateway keeps no
// access log; this guards that a failing upstream (the one error path that knows the URL) puts
// the secret neither in a log line nor in the error body sent back.
func TestForward_DeadUpstream_URLSecretNotLoggedOrEchoed(t *testing.T) {
	dead := httptest.NewServer(http.NotFoundHandler())
	dead.Close()
	var logs bytes.Buffer
	log.SetOutput(&logs)
	defer log.SetOutput(os.Stderr)
	app := fiber.New()
	Register(app, Config{AssetServiceURL: dead.URL, RequireAuth: requireAuth, OptionalAuth: optionalAuth})
	const secret = "LEAKCHECKpreviewKey0123456789abcdefghijklmn"
	for _, u := range []string{
		"/api/v1/assets/11111111-2222-4333-8444-555555555555/previews/66666666-7777-4888-8999-000000000000/pages/1/lg?s=" + secret,
		"/api/v1/downloads/" + secret,
	} {
		resp, err := app.Test(httptest.NewRequest("GET", u, nil), 5000)
		if err != nil {
			t.Fatal(err)
		}
		body, _ := io.ReadAll(resp.Body)
		if resp.StatusCode < 500 {
			t.Fatalf("%s reached no failing upstream: %d", u, resp.StatusCode)
		}
		if bytes.Contains(body, []byte(secret)) || bytes.Contains(logs.Bytes(), []byte(secret)) {
			t.Fatalf("secret leaked: body %q log %q", body, logs.String())
		}
	}
}
