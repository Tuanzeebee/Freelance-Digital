package handler

import "github.com/gofiber/fiber/v2"

func Register(app *fiber.App) {
	api := app.Group("/api/v1/users")
	api.Get("/:id", getUser)
	api.Post("/", createUser)
}

func getUser(c *fiber.Ctx) error {
	id := c.Params("id")
	return c.JSON(fiber.Map{"id": id, "message": "not implemented"})
}

func createUser(c *fiber.Ctx) error {
	return c.Status(fiber.StatusNotImplemented).JSON(fiber.Map{"message": "not implemented"})
}
