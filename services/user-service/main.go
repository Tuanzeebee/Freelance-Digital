package main

import (
	"log"
	"os"

	"github.com/gofiber/fiber/v2"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/handler"
)

func main() {
	app := fiber.New(fiber.Config{
		AppName:               "user-service",
		DisableStartupMessage: true,
	})

	app.Get("/health", func(c *fiber.Ctx) error {
		return c.JSON(fiber.Map{"status": "ok", "service": "user-service"})
	})

	handler.Register(app)

	port := os.Getenv("PORT")
	if port == "" {
		port = "8081"
	}
	log.Printf("user-service listening on :%s", port)
	if err := app.Listen(":" + port); err != nil {
		log.Fatalf("server error: %v", err)
	}
}
