package main

import (
	"log"
	"os"
	"os/signal"
	"syscall"
	"time"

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

	requireAuth, optionalAuth := middleware.Auth()
	proxy.Register(app, proxy.Config{RequireAuth: requireAuth, OptionalAuth: optionalAuth})

	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}
	go func() {
		log.Printf("api-gateway listening on :%s", port)
		if err := app.Listen(":" + port); err != nil {
			log.Fatalf("server error: %v", err)
		}
	}()

	// Without this, SIGTERM (docker stop, every deploy) killed the process as PID 1
	// with exit 2 and cut in-flight requests; now they drain first.
	sig := make(chan os.Signal, 1)
	signal.Notify(sig, syscall.SIGINT, syscall.SIGTERM)
	<-sig
	log.Println("shutting down...")
	_ = app.ShutdownWithTimeout(10 * time.Second)
}
