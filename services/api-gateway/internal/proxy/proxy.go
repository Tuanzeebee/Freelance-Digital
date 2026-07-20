package proxy

import (
	"os"

	"github.com/gofiber/fiber/v2"
	fiberproxy "github.com/gofiber/fiber/v2/middleware/proxy"
)

// Config carries the routing dependencies built in main.
type Config struct {
	UserServiceURL string
	RequireAuth    fiber.Handler // 401 without a valid access token
	OptionalAuth   fiber.Handler // guest allowed; invalid token still 401
}

// Register wires the /api/v1 routing table. Identity headers are stripped
// globally before this runs (see main), so upstream services only ever see
// X-User-* values the gateway itself signed.
//
// Route → auth mapping (Module 01 §4 + Module 02 §3):
//   - /auth/*                          public (login/register/... gate themselves)
//   - /skills, /username-available     public catalog/lookup
//   - GET /profiles/:username[/...]    optional (public view, guest ok)
//   - /profiles/me*, /reviews, rest    require access token
func Register(app *fiber.App, cfg Config) {
	if cfg.UserServiceURL == "" {
		cfg.UserServiceURL = envOr("USER_SERVICE_URL", "http://user-service:8081")
	}
	user := forward(cfg.UserServiceURL)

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

	// -- everything else on user-service (me, wallets, rbac, reviews) --
	api.All("/*", cfg.RequireAuth, user)
}

// forward proxies the request unchanged (path + query) to the given base URL.
func forward(base string) fiber.Handler {
	return func(c *fiber.Ctx) error {
		return fiberproxy.Do(c, base+c.OriginalURL())
	}
}

func envOr(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}
