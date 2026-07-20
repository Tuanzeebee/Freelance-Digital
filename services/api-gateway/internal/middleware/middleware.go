package middleware

import (
	"github.com/gofiber/fiber/v2"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"
)

// Register attaches global middleware to the gateway. Identity headers are
// stripped from EVERY inbound request (Module 02 D6): only values this
// gateway sets — and HMAC-signs — after JWT verification may reach upstream
// services, including on public routes that skip auth entirely.
func Register(app *fiber.App) {
	app.Use(goauth.StripIdentityHeaders())
	app.Use(func(c *fiber.Ctx) error {
		c.Set("X-Service", "api-gateway")
		return c.Next()
	})
}
