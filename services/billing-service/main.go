// billing-service: plans, subscriptions, invoices and the AI credit wallet (ADR-048).
package main

import (
	"context"
	"log"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/gofiber/fiber/v2"

	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/config"
	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/db"
	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/queue"
	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/repository"
)

func main() {
	cfg, err := config.Load()
	if err != nil {
		log.Fatalf("config: %v", err)
	}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	pool, err := db.New(ctx, cfg.DatabaseURL)
	if err != nil {
		log.Fatalf("db: %v", err)
	}
	defer pool.Close()
	store := repository.NewStore(pool)

	// The publisher dials on its first publish, so a dead broker never keeps billing-service from
	// serving HTTP; events wait in the outbox and the relay retries.
	pub := queue.NewRabbitPublisher(cfg.RabbitURL)
	defer pub.Close()
	relayDone := make(chan struct{})
	go func() {
		defer close(relayDone)
		queue.RunOutboxRelay(ctx, store, pub, time.Second)
	}()

	app := fiber.New(fiber.Config{AppName: "billing-service", DisableStartupMessage: true, BodyLimit: 64 << 10})
	app.Get("/health", func(c *fiber.Ctx) error {
		return c.JSON(fiber.Map{"status": "ok", "service": "billing-service"})
	})

	go func() {
		log.Printf("billing-service listening on :%s", cfg.Port)
		if err := app.Listen(":" + cfg.Port); err != nil {
			log.Fatalf("listen: %v", err)
		}
	}()

	sig := make(chan os.Signal, 1)
	signal.Notify(sig, syscall.SIGINT, syscall.SIGTERM)
	<-sig
	log.Println("shutting down...")
	_ = app.ShutdownWithTimeout(10 * time.Second)
	cancel()
	select {
	case <-relayDone:
	case <-time.After(10 * time.Second):
		log.Println("outbox relay did not stop in time")
	}
}
