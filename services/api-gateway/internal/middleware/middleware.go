package middleware

import "github.com/gofiber/fiber/v2"

// Register attaches global middleware (request tagging) to the gateway. JWT
// verification is exposed via the JWT() factory so it can be selectively
// applied to protected route groups.
func Register(app *fiber.App) {
	app.Use(func(c *fiber.Ctx) error {
		c.Set("X-Service", "api-gateway")
		return c.Next()
	})
}
