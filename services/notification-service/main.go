package main

import (
	"context"
	"log"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/gofiber/fiber/v2"
	fiberws "github.com/gofiber/websocket/v2"

	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/config"
	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/consumer"
	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/db"
	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/repository"
	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/usecase"
	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/websocket"
)

func main() {
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	cfg, err := config.Load()
	if err != nil {
		log.Fatalf("config: %v", err)
	}
	pool, err := db.New(ctx, cfg.DatabaseURL)
	if err != nil {
		log.Fatalf("db: %v", err)
	}
	defer pool.Close()

	hub := websocket.NewHub()

	// Task 4 swaps NopPusher for the fan-out to the hub; until then events are stored but not pushed live.
	uc := usecase.NewNotificationUsecase(repository.NewStore(pool), usecase.NopPusher{})
	go func() {
		// Run returns only when ctx is cancelled; it reconnects by itself after a broker outage.
		if err := consumer.Run(ctx, cfg.RabbitURL, uc.Ingest); err != nil {
			log.Fatalf("consumer: %v", err)
		}
	}()

	app := fiber.New(fiber.Config{
		AppName:               "notification-service",
		DisableStartupMessage: true,
	})

	app.Get("/health", func(c *fiber.Ctx) error {
		return c.JSON(fiber.Map{"status": "ok", "service": "notification-service"})
	})

	app.Use("/ws", func(c *fiber.Ctx) error {
		if !fiberws.IsWebSocketUpgrade(c) {
			return fiber.ErrUpgradeRequired
		}
		return c.Next()
	})
	// Realtime notifications: one socket per user session. The gateway is the
	// sole ingress and injects X-User-ID after JWT verification; when present
	// it must match the subscribed id (no listening on someone else's stream).
	app.Get("/ws/:user_id", fiberws.New(func(conn *fiberws.Conn) {
		userID := conn.Params("user_id")
		if gw := conn.Headers("X-User-Id"); gw != "" && gw != userID {
			_ = conn.Close()
			return
		}
		hub.Register(userID, conn)
		defer hub.Unregister(userID, conn)
		// Read loop: clients never send; it exists to detect the close.
		for {
			if _, _, err := conn.ReadMessage(); err != nil {
				return
			}
		}
	}))

	go func() {
		log.Printf("notification-service listening on :%s", cfg.Port)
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
