package proxy

import (
	"os"

	"github.com/gofiber/fiber/v2"
	fiberproxy "github.com/gofiber/fiber/v2/middleware/proxy"
)

// Config carries the routing dependencies built in main.
type Config struct {
	UserServiceURL    string
	AssetServiceURL   string
	EscrowServiceURL  string
	DisputeServiceURL string
	JobServiceURL     string
	AIServiceURL      string
	RequireAuth       fiber.Handler // 401 without a valid access token
	OptionalAuth      fiber.Handler // guest allowed; invalid token still 401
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
//   - other /assets*, /me/assets*,
//     /downloads/*                     asset-service; auth decided below
//   - /orders*, /me/orders*, /admin/{payments,refunds,payouts,orders}/*,
//     /dev/*                           escrow-service, require access token
//   - POST /payments/webhook/:provider escrow-service, public (provider-signed)
//   - GET /orders/:id/proof            escrow-service, public (hashes only)
//   - GET /cases/:case_no/proof        dispute-service, public (hashes only)
//   - /cases*, /me/cases, /staff/*     dispute-service, require access token
//   - GET /evidence-links/:token       dispute-service, public (signed 60s token)
//   - POST /assets/:id/reports         dispute-service, optional (guests report)
//   - POST /reports/verify-email       dispute-service, public (one-time email token)
//   - GET /jobs, /jobs/:id,
//     /jobs/:id/attachments/:aid/content job-service, optional (open jobs are public)
//   - other /jobs*, /me/jobs*, /me/proposals*,
//     /moderation/jobs*                job-service, require access token
//   - POST /matching/match             ai-service, require access token (only this
//     route; ai-service has no auth, so /matching/freelancer/register stays closed)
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
	user := forward(cfg.UserServiceURL)
	asset := forward(cfg.AssetServiceURL)
	escrow := forward(cfg.EscrowServiceURL)
	dispute := forward(cfg.DisputeServiceURL)
	job := forward(cfg.JobServiceURL)
	ai := forward(cfg.AIServiceURL)

	// public media (avatar variants)
	app.Get("/media/*", user)

	api := app.Group("/api/v1")

	// service-to-service surface is never reachable from outside
	api.All("/internal/*", func(c *fiber.Ctx) error {
		return c.SendStatus(fiber.StatusNotFound)
	})

	// -- public --
	api.All("/auth/*", user)
	api.Get("/skills", user)
	api.Get("/username-available", user)

	// -- profiles: literal "me" before the :username wildcard --
	api.All("/profiles/me", cfg.RequireAuth, user)
	api.All("/profiles/me/*", cfg.RequireAuth, user)
	api.Get("/profiles/:username", cfg.OptionalAuth, user)
	api.Get("/profiles/:username/portfolio", cfg.OptionalAuth, user)
	api.Get("/profiles/:username/reviews", cfg.OptionalAuth, user)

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
	api.All("/assets", cfg.RequireAuth, asset)
	api.All("/assets/*", cfg.RequireAuth, asset)
	api.All("/me/assets", cfg.RequireAuth, asset)
	api.All("/me/assets/*", cfg.RequireAuth, asset)
	api.Get("/downloads/:token", asset)
	api.All("/moderation/assets/*", cfg.RequireAuth, asset)

	// -- escrow-service (Module 05, ADR-004): orders and both payment rails.
	// The provider webhook has no JWT: escrow-service verifies the provider
	// signature itself. Admin paths are role-checked inside escrow-service.
	api.Post("/payments/webhook/:provider", escrow)
	api.Get("/orders/:id/proof", escrow) // anyone can verify an order's anchored history
	for _, p := range []string{"/orders", "/orders/*", "/me/orders", "/me/orders/*", "/me/escrow-summary",
		"/me/payout-accounts", "/me/payout-accounts/*", "/admin/payments/*", "/admin/refunds", "/admin/refunds/*",
		"/admin/payouts", "/admin/payouts/*", "/admin/orders/*", "/dev/*"} {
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

	// -- job-service (ADR-008): open jobs and their clean files are public;
	// every other verb and path needs a token. Roles are checked in the service.
	api.Get("/jobs", cfg.OptionalAuth, job)
	api.Get("/jobs/:id", cfg.OptionalAuth, job)
	api.Get("/jobs/:id/attachments/:aid/content", cfg.OptionalAuth, job)
	for _, p := range []string{"/jobs", "/jobs/*", "/me/jobs", "/me/jobs/*", "/me/proposals", "/me/proposals/*",
		"/moderation/jobs", "/moderation/jobs/*"} {
		api.All(p, cfg.RequireAuth, job)
	}

	// -- ai-service: exactly one route. ai-service has no auth of its own, so
	// everything else under /matching (freelancer/register, health) falls to the
	// catch-all below and never reaches it.
	// ponytail: no per-account limit here; add a gateway limiter if /matching/match is abused
	api.Post("/matching/match", cfg.RequireAuth, ai)

	// -- everything else on user-service (me, wallets, rbac, reviews) --
	api.All("/*", cfg.RequireAuth, user)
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

func envOr(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}
