package main

import (
	"context"
	"log"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/gofiber/fiber/v2"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/config"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/db"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/handler"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/ipfs"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/queue"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/repository"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/usecase"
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

	publisher, err := queue.NewRabbitPublisher(cfg.RabbitURL)
	if err != nil {
		log.Fatalf("rabbitmq: %v", err)
	}
	defer publisher.Close()

	var ipfsClient ipfs.Client
	if cfg.PinataJWT != "" {
		ipfsClient = ipfs.NewPinata(cfg.PinataJWT)
	} else {
		log.Println("PINATA_JWT not set — IPFS pinning disabled, assets stored without CID")
		ipfsClient = ipfs.NewNoop()
	}

	// --- Repositories & usecases
	assetRepo := repository.NewAssetRepository(pool)
	uploadUC := usecase.NewUploadUsecase(assetRepo, ipfsClient, publisher, usecase.ZipLimits{
		MaxDeclaredBytes: cfg.MaxDeclaredBytes,
		MaxMemberBytes:   cfg.MaxMemberBytes,
		MaxFiles:         cfg.MaxFiles,
	})
	statusUC := usecase.NewStatusUsecase(assetRepo)

	// State machine consumer: detection + registry outcomes → Postgres.
	go func() {
		err := publisher.ConsumeStatusEvents(ctx, map[string]queue.Handler{
			usecase.TopicDetectionCompleted: statusUC.ApplyDetection,
			usecase.TopicRegistryConfirmed:  statusUC.ApplyRegistry,
		})
		if err != nil {
			log.Fatalf("status consumer: %v", err)
		}
	}()

	// --- HTTP
	app := fiber.New(fiber.Config{
		AppName:               "asset-service",
		DisableStartupMessage: true,
		BodyLimit:             int(cfg.MaxUploadBytes),
	})
	app.Get("/health", func(c *fiber.Ctx) error {
		return c.JSON(fiber.Map{"status": "ok", "service": "asset-service"})
	})

	handler.NewAssetHandler(uploadUC, assetRepo).Register(app)

	// --- Run with graceful shutdown
	go func() {
		log.Printf("asset-service listening on :%s", cfg.Port)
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
