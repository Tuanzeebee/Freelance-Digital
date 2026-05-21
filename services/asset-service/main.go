package main

import (
	"log"
	"os"

	"github.com/gofiber/fiber/v2"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/handler"
)

func main() {
	app := fiber.New(fiber.Config{
		AppName:               "asset-service",
		DisableStartupMessage: true,
	})

	app.Get("/health", func(c *fiber.Ctx) error {
		return c.JSON(fiber.Map{"status": "ok", "service": "asset-service"})
	})

	handler.Register(app)

	port := os.Getenv("PORT")
	if port == "" {
		port = "8082"
	}
	log.Printf("asset-service listening on :%s", port)
	if err := app.Listen(":" + port); err != nil {
		log.Fatalf("server error: %v", err)
	}
}
