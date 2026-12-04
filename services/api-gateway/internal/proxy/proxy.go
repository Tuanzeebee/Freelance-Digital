package proxy

import (
	"os"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/gofiber/fiber/v2"
	fiberproxy "github.com/gofiber/fiber/v2/middleware/proxy"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"
)

// Config carries the routing dependencies built in main.
type Config struct {
	UserServiceURL         string
	AssetServiceURL        string
	EscrowServiceURL       string
	DisputeServiceURL      string
	JobServiceURL          string
	AIServiceURL           string
	NotificationServiceURL string
	BillingServiceURL      string
	MCPServerURL           string
	RequireAuth            fiber.Handler // 401 without a valid access token
	OptionalAuth           fiber.Handler // guest allowed; invalid token still 401
	// MCP admits an MCP access token (aud prova-mcp) carrying the scope; WebOrMCP picks it or
	// the given web handler by the token's audience (ADR-060). Nil: MCP tokens are refused.
	MCP      func(scope string) fiber.Handler
	WebOrMCP func(web fiber.Handler, scope string) fiber.Handler
	// X402 is the pay-per-call similarity check (ADR-063). Nil: read from the environment.
	X402 *X402Config
}

// Register wires the /api/v1 routing table. Identity headers are stripped
// globally before this runs (see main), so upstream services only ever see
// X-User-* values the gateway itself signed.
//
// Route → auth mapping (Module 01 §4 + Module 02 §3 + Module 03 v2 §8):
//   - /auth/*                          public (login/register/... gate themselves)
//   - /skills, /username-available     public catalog/lookup
//   - GET /profiles/:username[/...]    optional (public view, guest ok)
//   - GET /assets*, /categories        optional (marketplace browse, guest ok)
//   - other /assets*, /me/assets*, /me/cart*,
//     /downloads/*                     asset-service; auth decided below
//   - /orders*, /me/orders*, /admin/{payments,refunds,payouts,orders,provider-commands}/*,
//     /dev/*                           escrow-service, require access token
//   - POST /payments/webhook/:provider escrow-service, public (provider-signed)
//   - GET /orders/:id/proof            escrow-service, public (hashes only)
//   - GET /offers/:id/licenses         escrow-service, public (ADR-050 slots left)
//   - POST /sandbox/topups/:id/*       escrow-service, public (one-time token, ADR-054)
//   - GET /cases/:case_no/proof        dispute-service, public (hashes only)
//   - /cases*, /me/cases, /staff/*     dispute-service, require access token
//   - GET /evidence-links/:token       dispute-service, public (signed 60s token)
//   - POST /assets/:id/reports         dispute-service, optional (guests report)
//   - POST /reports/verify-email       dispute-service, public (one-time email token)
//   - GET /jobs, /jobs/:id             job-service, optional (open jobs are public)
//   - GET /contracts/:id/proof         job-service, public (hashes only)
//   - other /jobs* (file downloads too), /me/jobs*, /me/proposals*,
//     /me/invitations*, /moderation/jobs*,
//     /contracts*, /me/contracts*      job-service, require access token
//   - POST /matching/match,            ai-service, require access token, 30/min per
//     POST /matching/score,            account each (only these routes; ai-service has
//     POST /pricing/job-budget
//     POST /ai/job-import/extract       (10/min, ADR-059)
//     no auth, so /matching/freelancer/register and
//     /pricing/suggest-price stay closed)
//   - /me/notifications,               notification-service, require access token,
//     /me/notifications/*              120/min per account across both (D11)
//   - GET /ws                          notification-service WebSocket (ws.go): token in a
//     (D7, D8, D11)                    "bearer." subprotocol, 10 opens/min per account
//   - GET /profile-cards               user-service, require access token, 120/min per account
//   - POST /admin/query                user-service, require access token, 120/min per account (ADR-036)
//   - POST /profiles/me/skills/proposals  user-service, require access token, 30/min per account (ADR-049)
//   - /admin/skills, /admin/skills/*   user-service, require access token, 120/min per account (ADR-049)
//   - POST /x402/similarity/check      ai-service /similarity/check behind the x402 paywall
//                                      (ADR-063), no account, 30/min per IP, only when X402_ENABLED
//   - GET /billing/plans               billing-service, public (ADR-048)
//   - POST /billing/webhook/stripe     billing-service, no token (Stripe signature), 120/min per IP
//   - POST /billing/ai/generations     billing-service, require access token, 10/min per account
//   - /billing, /billing/*             billing-service, require access token, 60/min per account
//   - /profiles/me*, /reviews, rest    require access token
func Register(app *fiber.App, cfg Config) {
	if cfg.UserServiceURL == "" {
		cfg.UserServiceURL = envOr("USER_SERVICE_URL", "http://user-service:8081")
	}
	if cfg.AssetServiceURL == "" {
		cfg.AssetServiceURL = envOr("ASSET_SERVICE_URL", "http://asset-service:8082")
	}
	if cfg.EscrowServiceURL == "" {
		cfg.EscrowServiceURL = envOr("ESCROW_SERVICE_URL", "http://escrow-service:8086")
	}
	if cfg.DisputeServiceURL == "" {
		cfg.DisputeServiceURL = envOr("DISPUTE_SERVICE_URL", "http://dispute-service:8087")
	}
	if cfg.JobServiceURL == "" {
		cfg.JobServiceURL = envOr("JOB_SERVICE_URL", "http://job-service:8088")
	}
	if cfg.AIServiceURL == "" {
		cfg.AIServiceURL = envOr("AI_SERVICE_URL", "http://ai-service:8084")
	}
	if cfg.NotificationServiceURL == "" {
		cfg.NotificationServiceURL = envOr("NOTIFICATION_SERVICE_URL", "http://notification-service:8085")
	}
	if cfg.BillingServiceURL == "" {
		cfg.BillingServiceURL = envOr("BILLING_SERVICE_URL", "http://billing-service:8089")
	}
	if cfg.MCPServerURL == "" {
		cfg.MCPServerURL = envOr("MCP_SERVER_URL", "http://mcp-server:8090")
	}
	if cfg.MCP == nil {
		cfg.MCP = func(string) fiber.Handler {
			return func(c *fiber.Ctx) error { return c.SendStatus(fiber.StatusUnauthorized) }
		}
	}
	if cfg.X402 == nil {
		cfg.X402 = x402FromEnv()
	}
	if cfg.WebOrMCP == nil {
		cfg.WebOrMCP = func(web fiber.Handler, _ string) fiber.Handler { return web }
	}
	user := forward(cfg.UserServiceURL)
	asset := forward(cfg.AssetServiceURL)
	escrow := forward(cfg.EscrowServiceURL)
	dispute := forward(cfg.DisputeServiceURL)
	job := forward(cfg.JobServiceURL)
	ai := forward(cfg.AIServiceURL)
	notif := forward(cfg.NotificationServiceURL)
	billing := forward(cfg.BillingServiceURL)

	// public media (avatar variants)
	app.Get("/media/*", user)

	// -- MCP (ADR-060): the OAuth authorization server is user-service, the MCP endpoint is
	// mcp-server. No account yet on these, so the limits are per IP.
	mcpServer := cfg.MCPServerURL
	discoveryLimit := perAccountLimit(120)
	app.Get("/.well-known/oauth-authorization-server", discoveryLimit, user)
	app.Get("/.well-known/openid-configuration", discoveryLimit, user)
	authorizeLimit := perAccountLimit(30)
	app.Get("/oauth/authorize", authorizeLimit, user)
	app.Get("/oauth/authorize/callback", authorizeLimit, user)
	tokenLimit := perAccountLimit(60)
	app.Post("/oauth/token", tokenLimit, user)
	app.Post("/oauth/revoke", tokenLimit, user)
	app.Post("/oauth/register", perAccountLimit(10), user) // user-service also allows 10/hour per IP
	mcpLimit := perAccountLimit(300)
	app.Get("/.well-known/oauth-protected-resource", mcpLimit, forward(mcpServer))
	app.Get("/.well-known/oauth-protected-resource/*", mcpLimit, forward(mcpServer))
	app.All("/mcp", mcpLimit, streamProxy(mcpServer+"/mcp"))

	api := app.Group("/api/v1")
	// Per-account limits that apply to MCP tokens only, so web callers keep what they had.
	mcpRead := mcpOnly(perAccountLimit(120))

	// service-to-service surface is never reachable from outside
	api.All("/internal/*", func(c *fiber.Ctx) error {
		return c.SendStatus(fiber.StatusNotFound)
	})

	// -- public --
	api.All("/auth/*", user)
	// The phone link of the KYC selfie: a one-time token instead of a session.
	api.All("/kyc/handoff/*", user)
	api.Get("/skills", user)
	api.Get("/username-available", user)

	// -- profiles: literal "me" before the :username wildcard --
	// Before /profiles/me/*: documents are the most sensitive upload, and the usecase's
	// 3-per-24h limit only counts accepted submissions.
	api.Post("/profiles/me/kyc", cfg.RequireAuth, perAccountLimit(10), user)
	// ADR-049: a proposal may add a catalog row; user-service also caps 5 pending per account.
	api.Post("/profiles/me/skills/proposals", cfg.RequireAuth, perAccountLimit(30), user)
	api.Get("/profiles/me", cfg.WebOrMCP(cfg.RequireAuth, "search"), mcpRead, user) // MCP: own skills for job search
	api.All("/profiles/me", cfg.RequireAuth, user)
	api.All("/profiles/me/*", cfg.RequireAuth, user)
	api.Get("/profiles/:username", cfg.WebOrMCP(cfg.OptionalAuth, "search"), mcpRead, user)
	api.Get("/profiles/:username/portfolio", cfg.OptionalAuth, user)
	api.Get("/profiles/:username/reviews", cfg.OptionalAuth, user)
	// Wave 1 (D18): cards of up to 50 accounts for the applicants page; one page load can ask several times.
	api.Get("/profile-cards", cfg.RequireAuth, perAccountLimit(120), user)
	// KYC reviewers: user-service checks the KYC_REVIEW_ALL permission itself.
	api.All("/admin/kyc", cfg.RequireAuth, perAccountLimit(120), user)
	api.All("/admin/kyc/*", cfg.RequireAuth, perAccountLimit(120), user)
	// Skill proposal review (ADR-049): user-service checks SKILL_CATALOG_MANAGE_ALL.
	api.All("/admin/skills", cfg.RequireAuth, perAccountLimit(120), user)
	api.All("/admin/skills/*", cfg.RequireAuth, perAccountLimit(120), user)
	// Prova Admin (ADR-036): one call carries up to 25 queries; user-service checks ADMIN_VIEW_ALL.
	api.Post("/admin/query", cfg.RequireAuth, perAccountLimit(120), user)

	// -- dispute-service violation reports (Module 06 Phase 5): guests may
	// report (they confirm by email). Before the /assets/* block below.
	api.Post("/assets/:id/reports", cfg.OptionalAuth, dispute)
	api.Post("/reports/verify-email", dispute)

	// -- asset-service (Module 03). Reads are guest-friendly; asset-service
	// itself enforces ownership. Writes always need a token. Download tokens
	// are self-authorizing (short-lived, single asset).
	api.Get("/categories", cfg.OptionalAuth, asset)
	api.Get("/assets", cfg.OptionalAuth, asset)
	api.Get("/assets/*", cfg.OptionalAuth, asset)
	api.Post("/assets/:id/track", cfg.OptionalAuth, asset)
	api.Post("/assets/:id/preview-sessions", cfg.OptionalAuth, perAccountLimit(30), asset) // PE-1 Part C: guests may preview
	// PE-2 Part B: an interactive site session needs a sign-in (Q5); asset-service also counts 30 a day.
	api.Post("/assets/:id/previews/:pid/site-session", cfg.RequireAuth, perAccountLimit(30), asset)
	api.All("/assets", cfg.RequireAuth, asset)
	api.All("/assets/*", cfg.RequireAuth, asset)
	api.Post("/me/assets/drafts/from-generation", cfg.WebOrMCP(cfg.RequireAuth, "drafts.create"), perAccountLimit(20), asset)
	api.All("/me/assets", cfg.RequireAuth, asset)
	api.All("/me/assets/*", cfg.RequireAuth, asset)
	api.All("/me/cart", cfg.RequireAuth, asset) // marketplace cart (ADR-047)
	api.All("/me/cart/*", cfg.RequireAuth, asset)
	api.Get("/downloads/:token", asset)
	api.Get("/licenses/:code", cfg.OptionalAuth, asset) // ADR-050: public verification, no buyer data
	api.All("/me/licenses", cfg.RequireAuth, asset)
	api.All("/moderation/assets/*", cfg.RequireAuth, asset)

	// -- escrow-service (Module 05, ADR-004): orders and both payment rails.
	// The provider webhook has no JWT: escrow-service verifies the provider
	// signature itself. Admin paths are role-checked inside escrow-service.
	api.Post("/payments/webhook/:provider", escrow)
	api.Get("/orders/:id/proof", escrow)    // anyone can verify an order's anchored history
	api.Get("/offers/:id/licenses", escrow) // ADR-050: licenses still on sale, no buyer data
	// ADR-054: the Sandbox Bank page has no session; its one-time token is checked by escrow-service.
	api.Post("/sandbox/topups/:id/preview", escrow)
	api.Post("/sandbox/topups/:id/confirm", escrow)
	for _, p := range []string{"/orders", "/orders/*", "/me/orders", "/me/orders/*", "/me/escrow-summary", "/me/escrow-stats",
		"/wallet/topups", "/wallet/topups/*", "/me/wallet/activity",
		"/me/payout-accounts", "/me/payout-accounts/*", "/admin/payments/*", "/admin/refunds", "/admin/refunds/*",
		"/admin/payouts", "/admin/payouts/*", "/admin/orders/*",
		"/admin/provider-commands", "/admin/provider-commands/*", "/dev/*"} {
		api.All(p, cfg.RequireAuth, escrow)
	}

	// -- dispute-service (Module 06, ADR-006): cases are opened through
	// escrow's POST /orders/:id/dispute; roles are checked inside the service.
	api.Get("/cases/:case_no/proof", dispute) // anyone can verify a case's anchored history
	for _, p := range []string{"/cases", "/cases/*", "/me/cases", "/me/cases/*", "/staff/*"} {
		api.All(p, cfg.RequireAuth, dispute)
	}
	// 60s signed staff evidence links: the token is the credential (audited).
	api.Get("/evidence-links/:token", dispute)

	// -- job-service (ADR-008): open jobs are public; every other verb and path,
	// downloading a clean file included (ruling 40), needs a token. Roles are
	// checked in the service.
	api.Get("/jobs", cfg.WebOrMCP(cfg.OptionalAuth, "search"), mcpRead, job)
	api.Get("/jobs/:id", cfg.WebOrMCP(cfg.OptionalAuth, "search"), mcpRead, job)
	api.Post("/me/jobs/drafts/from-generation", cfg.WebOrMCP(cfg.RequireAuth, "drafts.create"), perAccountLimit(20), job)
	api.Get("/jobs/:id/logo", cfg.OptionalAuth, job) // ADR-035: an <img> sends no token; public jobs only
	api.Get("/contracts/:id/proof", job)             // anyone can verify a contract's anchored history (hashes only)
	for _, p := range []string{"/jobs", "/jobs/*", "/me/jobs", "/me/jobs/*", "/me/proposals", "/me/proposals/*",
		"/me/invitations", "/me/invitations/*", "/moderation/jobs", "/moderation/jobs/*",
		"/contracts", "/contracts/*", "/me/contracts", "/me/contracts/*", "/me/job-stats"} {
		api.All(p, cfg.RequireAuth, job)
	}

	// -- ai-service: exactly these routes. ai-service has no auth of its own, so
	// everything else under /matching and /pricing (freelancer/register, health,
	// suggest-price) falls to the catch-all below and never reaches it.
	api.Post("/matching/match", cfg.WebOrMCP(cfg.RequireAuth, "search"), perAccountLimit(aiPerMinute), ai)
	api.Post("/matching/score", cfg.RequireAuth, perAccountLimit(aiPerMinute), ai)     // wave 1: fit score of given freelancers
	api.Post("/pricing/job-budget", cfg.RequireAuth, perAccountLimit(aiPerMinute), ai) // ADR-009
	// ADR-059: free text extraction before a paid job_import; Fiber's default 4 MiB body limit applies.
	if cfg.X402.Enabled { // agents pay per call, no account: the limit is per IP
		api.Post("/x402/similarity/check", perAccountLimit(30), x402Paywall(cfg.X402, cfg.AIServiceURL+"/api/v1/similarity/check"))
	}
	api.Post("/ai/job-import/extract", cfg.WebOrMCP(cfg.RequireAuth, "ai.generate"), perAccountLimit(10), ai)

	// -- notification-service (Đợt 0): the bell's REST and its WebSocket. Browsers cannot set
	// headers on a WebSocket, so wsBearer lifts the token out of the subprotocol for RequireAuth.
	chatLimit := perAccountLimit(120)
	api.All("/chat/*", cfg.RequireAuth, chatLimit, notif)
	notifLimit := perAccountLimit(120)
	api.All("/me/notifications", cfg.RequireAuth, notifLimit, notif)
	api.All("/me/notifications/*", cfg.RequireAuth, notifLimit, notif)
	api.Get("/ws", wsBearer, cfg.RequireAuth, perAccountLimit(10),
		wsProxy(strings.Replace(cfg.NotificationServiceURL, "http", "ws", 1)+"/ws"))

	// -- billing-service (ADR-048): the plan catalog is public; Stripe calls its webhook without a
	// token (billing-service verifies the Stripe signature), limited per IP; generations spend AI
	// credits and call OpenAI, 10/min per account; everything else needs a token.
	api.Get("/billing/plans", billing)
	api.Post("/billing/webhook/stripe", perAccountLimit(120), billing)
	api.Post("/billing/ai/generations", cfg.RequireAuth, perAccountLimit(10), billing)
	// MCP (ADR-060): credits read, quotes and their run, generations with receipts. Confirming a
	// quote on the web (/quotes/:id/confirm) stays web-only under the catch-all below.
	creditsLimit := perAccountLimit(60)
	api.Get("/billing/me", cfg.WebOrMCP(cfg.RequireAuth, "credits"), creditsLimit, billing)
	api.Get("/billing/credits/transactions", cfg.WebOrMCP(cfg.RequireAuth, "credits"), creditsLimit, billing)
	quoteLimit := perAccountLimit(30)
	api.Post("/billing/ai/quotes", cfg.MCP("ai.generate"), quoteLimit, billing)
	api.Get("/billing/ai/quotes/:id", cfg.WebOrMCP(cfg.RequireAuth, "ai.generate"), quoteLimit, billing)
	api.Post("/billing/ai/quotes/:id/run", cfg.MCP("ai.generate"), quoteLimit, billing)
	api.Post("/billing/ai/quotes/:id/confirm-elicited", cfg.MCP("ai.generate"), quoteLimit, billing)
	// Saying no is always safe, so an MCP client may cancel (the user declined the elicitation).
	api.Post("/billing/ai/quotes/:id/cancel", cfg.WebOrMCP(cfg.RequireAuth, "ai.generate"), quoteLimit, billing)
	api.Get("/billing/ai/generations/:id", cfg.WebOrMCP(cfg.RequireAuth, "ai.generate"), quoteLimit, billing)
	billingLimit := perAccountLimit(60)
	api.All("/billing", cfg.RequireAuth, billingLimit, billing)
	api.All("/billing/*", cfg.RequireAuth, billingLimit, billing)

	// -- everything else on user-service (me, wallets, rbac, reviews) --
	api.All("/*", cfg.RequireAuth, user)
}

// aiPerMinute caps each ai-service route per account: one Vietnamese match
// query is ~1s of ai-service CPU, and ai-service also runs the M03 detection consumer.
const aiPerMinute = 30

// perAccountLimit allows perMinute calls per verified account (RequireAuth
// runs first), falling back to the client IP, in one fixed window shared by
// every key (the map never holds more than a minute of callers). fiber's
// middleware/limiter would pull tinylib/msgp into go.mod, a new module.
// ponytail: in-memory per gateway pod (N pods allow N x perMinute), bursts up to 2x at a window edge; a Redis window if the gateway scales out
func perAccountLimit(perMinute int) fiber.Handler {
	var mu sync.Mutex
	start, calls := time.Now(), map[string]int{}
	return func(c *fiber.Ctx) error {
		key := "ip:" + c.IP()
		if claims, ok := goauth.ClaimsFromContext(c); ok {
			key = "acct:" + claims.AccountID.String()
		}
		mu.Lock()
		if time.Since(start) >= time.Minute {
			start, calls = time.Now(), map[string]int{}
		}
		calls[key]++
		n, left := calls[key], time.Minute-time.Since(start)
		mu.Unlock()
		if n > perMinute {
			c.Set(fiber.HeaderRetryAfter, strconv.Itoa(int(left/time.Second)+1))
			return fail(c, fiber.StatusTooManyRequests, "RATE_LIMITED", "too many requests; retry in a minute")
		}
		return c.Next()
	}
}

// fail answers with the platform error envelope.
func fail(c *fiber.Ctx, status int, code, msg string) error {
	return c.Status(status).JSON(fiber.Map{
		"success": false,
		"data":    nil,
		"error":   fiber.Map{"code": code, "message": msg},
	})
}

// forward proxies the request (path + query) to the given base URL. The
// client IP is re-stamped in X-Forwarded-For — overwriting any client-sent
// value — so services can rate-limit per client, not per gateway.
func forward(base string) fiber.Handler {
	return func(c *fiber.Ctx) error {
		c.Request().Header.Set(fiber.HeaderXForwardedFor, c.IP())
		return fiberproxy.Do(c, base+c.OriginalURL())
	}
}

// mcpOnly applies h only to requests authenticated with an MCP token (claims carry a client_id).
func mcpOnly(h fiber.Handler) fiber.Handler {
	return func(c *fiber.Ctx) error {
		if claims, ok := goauth.ClaimsFromContext(c); ok && claims.ClientID != "" {
			return h(c)
		}
		return c.Next()
	}
}

func envOr(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}
