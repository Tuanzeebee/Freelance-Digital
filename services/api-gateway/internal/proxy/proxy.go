package proxy

import "github.com/gofiber/fiber/v2"

// Register attaches reverse-proxy routes to downstream services.
// TODO: implement routing to user-service, asset-service, blockchain-service, ai-service, notification-service.
func Register(app *fiber.App) {
	app.All("/api/*", func(c *fiber.Ctx) error {
		return c.Status(fiber.StatusNotImplemented).JSON(fiber.Map{
			"message": "proxy not yet wired",
			"path":    c.Path(),
		})
	})
}
