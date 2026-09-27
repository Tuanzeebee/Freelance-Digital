package proxy

import (
	"os"

	"github.com/gofiber/fiber/v2"
	fiberproxy "github.com/gofiber/fiber/v2/middleware/proxy"
)

// Config carries the routing dependencies built in main.
type Config struct {
	UserServiceURL  string
	AssetServiceURL string
	RequireAuth     fiber.Handler // 401 without a valid access token
	OptionalAuth    fiber.Handler // guest allowed; invalid token still 401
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
//   - /profiles/me*, /reviews, rest    require access token
func Register(app *fiber.App, cfg Config) {
	if cfg.UserServiceURL == "" {
		cfg.UserServiceURL = envOr("USER_SERVICE_URL", "http://user-service:8081")
	}
	if cfg.AssetServiceURL == "" {
		cfg.AssetServiceURL = envOr("ASSET_SERVICE_URL", "http://asset-service:8082")
	}
	user := forward(cfg.UserServiceURL)
	asset := forward(cfg.AssetServiceURL)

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
