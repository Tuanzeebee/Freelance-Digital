package main

import (
	"log"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/gofiber/fiber/v2"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/config"
)

// Scaffold: config, /health and /metrics only. Task 8 wires db, redis, MinIO,
// clamd, auth and the job handlers.
func main() {
	cfg, err := config.Load()
	if err != nil {
		log.Fatalf("config: %v", err)
	}

	app := fiber.New(fiber.Config{
		AppName:               "job-service",
		DisableStartupMessage: true,
		BodyLimit:             64 << 10, // attachments go to MinIO, never through here
	})
	app.Get("/health", func(c *fiber.Ctx) error {
		return c.JSON(fiber.Map{"status": "ok", "service": "job-service"})
	})
	// Prometheus scrape on the service port; the gateway never proxies it.
	app.Get("/metrics", func(c *fiber.Ctx) error {
		c.Set(fiber.HeaderContentType, "text/plain; version=0.0.4; charset=utf-8")
		return c.SendString("# HELP job_service_up 1 while job-service is running.\n# TYPE job_service_up gauge\njob_service_up 1\n")
	})

	go func() {
		log.Printf("job-service listening on :%s", cfg.Port)
		if err := app.Listen(":" + cfg.Port); err != nil {
			log.Fatalf("listen: %v", err)
		}
	}()

	sig := make(chan os.Signal, 1)
	signal.Notify(sig, syscall.SIGINT, syscall.SIGTERM)
	<-sig
	log.Println("shutting down...")
	_ = app.ShutdownWithTimeout(10 * time.Second)
}
