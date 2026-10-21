package main

import (
	"context"
	"log"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/gofiber/fiber/v2"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"
	filescan "github.com/Tuanzeebee/Freelance-Digital/packages/go-filescan"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/config"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/db"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/handler"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/queue"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/redisx"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/repository"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/storage"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/usecase"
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

	rdb, err := redisx.New(ctx, cfg.RedisURL)
	if err != nil {
		log.Fatalf("redis: %v", err)
	}
	defer rdb.Close()

	blob, err := storage.New(storage.Config{Endpoint: cfg.MinIOEndpoint, PublicEndpoint: cfg.MinIOPublicEndpoint,
		AccessKey: cfg.MinIOAccessKey, SecretKey: cfg.MinIOSecretKey, UseSSL: cfg.MinIOUseSSL})
	if err != nil {
		log.Fatalf("minio: %v", err)
	}

	store := repository.NewStore(pool)
	jobs := usecase.NewJobUsecase(store, usecase.JobSettings{JobsPerDay: cfg.JobsPerDay, StrikeLimit: cfg.StrikeLimit,
		StrikeWindow: cfg.StrikeWindow, RescanAfter: cfg.RescanAfter})
	files := usecase.NewAttachmentUsecase(store, blob, &filescan.Clamd{Addr: cfg.ClamdAddr, Timeout: 2 * time.Minute},
		usecase.AttachmentSettings{StagingBucket: cfg.StagingBucket, AttachBucket: cfg.AttachBucket,
			MaxBytes: cfg.AttachMaxBytes, MaxFiles: cfg.AttachMaxFiles, UploadTTL: cfg.UploadTTL,
			RescanAfter: cfg.RescanAfter, StrikeWindow: cfg.StrikeWindow, StrikeLimit: cfg.StrikeLimit, DataKey: cfg.DataKey})

	proposals := usecase.NewProposalUsecase(store)
	invitations := usecase.NewInvitationUsecase(store)

	// The publisher dials on its first publish, so a dead broker never keeps job-service from
	// serving HTTP; events wait in the outbox and the relay retries.
	pub := queue.NewRabbitPublisher(cfg.RabbitURL)
	defer pub.Close()
	relayDone := make(chan struct{})
	go func() {
		defer close(relayDone)
		queue.RunOutboxRelay(ctx, store, pub, time.Second)
	}()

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
	handler.New(jobs, files, proposals, invitations, redisx.NewRateLimiter(rdb)).
		Register(app, goauth.InternalAuth(cfg.InternalHMACSecret),
			goauth.InternalAuth(cfg.InternalHMACSecret, goauth.InternalAuthOptions{Optional: true}))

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
	cancel() // stop the relay before the deferred pool and publisher close under it
	select {
	case <-relayDone:
	case <-time.After(10 * time.Second):
		log.Println("outbox relay did not stop in time")
	}
}
