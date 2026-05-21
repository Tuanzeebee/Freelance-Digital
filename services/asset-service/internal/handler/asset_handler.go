package handler

import "github.com/gofiber/fiber/v2"

func Register(app *fiber.App) {
	api := app.Group("/api/v1/assets")
	api.Post("/upload", upload)
	api.Get("/:id", get)
}

func upload(c *fiber.Ctx) error {
	return c.Status(fiber.StatusNotImplemented).JSON(fiber.Map{"message": "upload not implemented"})
}

func get(c *fiber.Ctx) error {
	return c.JSON(fiber.Map{"id": c.Params("id"), "message": "not implemented"})
}
