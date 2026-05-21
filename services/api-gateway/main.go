package main

import (
	"log"
	"os"

	"github.com/gofiber/fiber/v2"

	"github.com/Tuanzeebee/Freelance-Digital/services/api-gateway/internal/health"
	"github.com/Tuanzeebee/Freelance-Digital/services/api-gateway/internal/middleware"
	"github.com/Tuanzeebee/Freelance-Digital/services/api-gateway/internal/proxy"
)

func main() {
	app := fiber.New(fiber.Config{
		AppName:               "api-gateway",
		DisableStartupMessage: true,
	})

	middleware.Register(app)
	health.Register(app)
	proxy.Register(app)

	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}
	log.Printf("api-gateway listening on :%s", port)
	if err := app.Listen(":" + port); err != nil {
		log.Fatalf("server error: %v", err)
	}
}
