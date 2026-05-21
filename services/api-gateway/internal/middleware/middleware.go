package middleware

import "github.com/gofiber/fiber/v2"

// Register attaches JWT, RateLimit, CORS middleware.
// TODO: wire actual JWT verification, rate limiter, CORS config.
func Register(app *fiber.App) {
	app.Use(func(c *fiber.Ctx) error {
		c.Set("X-Service", "api-gateway")
		return c.Next()
	})
}
