package proxy

import (
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gofiber/fiber/v2"
)

const mcpToken = "Bearer mcp-all-scopes"

// Fakes with the real middleware's audience behaviour: the web verifiers refuse an MCP
// token; MCP and WebOrMCP accept it (all four scopes granted).
func webRequire(c *fiber.Ctx) error {
	if a := c.Get("Authorization"); a == "" || a == mcpToken {
		return c.SendStatus(fiber.StatusUnauthorized)
	}
	return c.Next()
}

func webOptional(c *fiber.Ctx) error {
	if c.Get("Authorization") == mcpToken {
		return c.SendStatus(fiber.StatusUnauthorized)
	}
	return c.Next()
}

func fakeMCP(string) fiber.Handler {
	return func(c *fiber.Ctx) error {
		if c.Get("Authorization") != mcpToken {
			return c.SendStatus(fiber.StatusUnauthorized)
		}
		return c.Next()
	}
}

func fakeWebOrMCP(web fiber.Handler, scope string) fiber.Handler {
	m := fakeMCP(scope)
	return func(c *fiber.Ctx) error {
		if c.Get("Authorization") == mcpToken {
			return m(c)
		}
		return web(c)
	}
}

// The spec §7 allowlist: the only routes an MCP token may reach that a guest may not.
var mcpAllowlist = map[string]bool{
	"GET /api/v1/jobs":                                    true,
	"GET /api/v1/jobs/:id":                                true,
	"GET /api/v1/profiles/:username":                      true,
	"GET /api/v1/profiles/me":                             true,
	"POST /api/v1/matching/match":                         true,
	"GET /api/v1/billing/me":                              true,
	"GET /api/v1/billing/credits/transactions":            true,
	"POST /api/v1/billing/ai/quotes":                      true,
	"GET /api/v1/billing/ai/quotes/:id":                   true,
	"POST /api/v1/billing/ai/quotes/:id/run":              true,
	"POST /api/v1/billing/ai/quotes/:id/confirm-elicited": true,
	"POST /api/v1/billing/ai/quotes/:id/cancel":           true,
	"GET /api/v1/billing/ai/generations/:id":              true,
	"POST /api/v1/ai/job-import/extract":                  true,
	"POST /api/v1/me/jobs/drafts/from-generation":         true,
	"POST /api/v1/me/assets/drafts/from-generation":       true,
}

func concrete(path string) string {
	parts := strings.Split(path, "/")
	for i, p := range parts {
		if strings.HasPrefix(p, ":") || p == "*" {
			parts[i] = "x1"
		}
	}
	return strings.Join(parts, "/")
}

// A route added later that lets an MCP token through fails here until someone decides.
func TestRouteGuard_MCPTokenAllScopes_OnlyAllowlistReachable(t *testing.T) {
	up := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { _, _ = io.WriteString(w, "hit") }))
	defer up.Close()
	app := fiber.New()
	Register(app, Config{UserServiceURL: up.URL, AssetServiceURL: up.URL, EscrowServiceURL: up.URL, DisputeServiceURL: up.URL,
		JobServiceURL: up.URL, AIServiceURL: up.URL, NotificationServiceURL: up.URL, BillingServiceURL: up.URL, MCPServerURL: up.URL,
		RequireAuth: webRequire, OptionalAuth: webOptional, MCP: fakeMCP, WebOrMCP: fakeWebOrMCP})

	reached := func(method, path, auth string) bool {
		req := httptest.NewRequest(method, path, strings.NewReader("{}"))
		req.Header.Set("Content-Type", "application/json")
		if auth != "" {
			req.Header.Set("Authorization", auth)
		}
		resp, err := app.Test(req, 5000)
		if err != nil {
			t.Fatal(err)
		}
		b, _ := io.ReadAll(resp.Body)
		return string(b) == "hit"
	}
	seen := map[string]bool{}
	checked := 0
	for _, routes := range app.Stack() {
		for _, r := range routes {
			switch r.Method {
			case "GET", "POST", "PUT", "PATCH", "DELETE":
			default:
				continue
			}
			key := r.Method + " " + r.Path
			if seen[key] || r.Path == "/api/v1/ws" {
				continue
			}
			seen[key] = true
			path := concrete(r.Path)
			if reached(r.Method, path, "") {
				continue // public: a token changes nothing
			}
			checked++
			got := reached(r.Method, path, mcpToken)
			if got && !mcpAllowlist[key] {
				t.Errorf("MCP token reaches %s, which is not in the allowlist", key)
			}
			if !got && mcpAllowlist[key] {
				t.Errorf("allowlisted %s refused an MCP token", key)
			}
		}
	}
	if checked < 50 {
		t.Fatalf("only %d protected routes checked", checked)
	}
	for k := range mcpAllowlist {
		if !seen[k] {
			t.Errorf("allowlisted route %s is not registered", k)
		}
	}
}
