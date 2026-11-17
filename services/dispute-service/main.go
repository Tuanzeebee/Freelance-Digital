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

	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/config"
	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/db"
	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/eip712"
	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/email"
	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/handler"
	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/queue"
	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/redisx"
	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/repository"
	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/storage"
	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/usecase"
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

	rabbit, err := queue.NewRabbitPublisher(cfg.RabbitURL)
	if err != nil {
		log.Fatalf("rabbitmq: %v", err)
	}
	defer rabbit.Close()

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
	// Demo clock (01_DESIGN §5): only in development/test, and before any
	// usecase is built. escrow's POST /dev/clock reaches us as dev.clock_advanced.
	var devClock *usecase.DevClock
	if cfg.DevClock {
		devClock = usecase.NewDevClock(store)
		usecase.Clock = devClock.Now
	}
	cases := usecase.NewCaseUsecase(store, usecase.CaseSettings{ResponseWindow: cfg.ResponseWindow,
		AnalysisTimeout: cfg.AnalysisTimeout, ReviewSLA: cfg.ReviewSLA, AppealWindow: cfg.AppealWindow,
		ClaimTTL: cfg.ClaimTTL, ModeratorMaxVND: cfg.ModeratorMaxVND, FreezeMax: cfg.FreezeMax,
		InfoWindow: cfg.InfoWindow, StrikeTTL: cfg.StrikeTTL, TierStrikes: cfg.TierStrikes, SuspendStrikes: cfg.SuspendStrikes,
		RequireSignature: cfg.RequireDecisionSignature, Domains: eip712.NewDomains(cfg.EIP712ChainID, cfg.AppEnv)})
	evidence := usecase.NewEvidenceUsecase(store, blob, &filescan.Clamd{Addr: cfg.ClamdAddr, Timeout: 2 * time.Minute},
		usecase.EvidenceSettings{StagingBucket: cfg.StagingBucket, EvidenceBucket: cfg.EvidenceBucket,
			MaxBytes: cfg.EvidenceMaxBytes, MaxFiles: cfg.EvidenceMaxFiles, UploadTTL: cfg.UploadTTL, DataKey: cfg.DataKey})

	var mailer usecase.Mailer = email.NoopSender{}
	if cfg.SMTPHost != "" {
		mailer = &email.SMTPSender{Host: cfg.SMTPHost, Port: cfg.SMTPPort, From: cfg.SMTPFrom, User: cfg.SMTPUser, Pass: cfg.SMTPPass}
	} else {
		log.Println("WARNING: SMTP_HOST not set — guest report confirmation emails are dropped")
	}
	limiter := redisx.NewRateLimiter(rdb)
	reports := usecase.NewReportUsecase(cases, mailer, limiter, usecase.ReportSettings{DataKey: cfg.DataKey,
		VerifyTTL: cfg.ReportVerifyTTL, PerDay: cfg.ReportsPerDay, PublicWebURL: cfg.PublicWebURL})

	// Cases are opened only from escrow events: escrow.disputed (ADR-006 Q2)
	// and escrow.claim_opened (post_release, ADR-053). The outbox relay and
	// deadline escalation run in dispute-worker.
	go rabbit.ConsumeForever(ctx, queue.EscrowQueue, []queue.Binding{
		{Exchange: queue.ExchangePlatformEvents, RoutingKey: usecase.TopicEscrowDisputed, Handle: cases.OpenFromEscrow},
		{Exchange: queue.ExchangePlatformEvents, RoutingKey: usecase.TopicEscrowClaimOpened, Handle: cases.OpenFromClaim},
	})
	// Machine checks: rules over asset-worker's re-check may decide for the
	// buyer; AI recommendations are only stored (D1).
	go rabbit.ConsumeForever(ctx, queue.AnalysisQueue, []queue.Binding{
		{Exchange: queue.ExchangePlatformEvents, RoutingKey: usecase.TopicIntegrityChecked, Handle: cases.ApplyIntegrity},
		{Exchange: queue.ExchangePlatformEvents, RoutingKey: usecase.TopicAIAnalyzed, Handle: cases.ApplyAIAnalysis},
		{Exchange: queue.ExchangePlatformEvents, RoutingKey: usecase.TopicAIViolationChecked, Handle: cases.ApplyViolationCheck},
	})
	// Reports need the asset's seller and the reporter's KYC status.
	go rabbit.ConsumeForever(ctx, queue.ProjectionQueue, []queue.Binding{
		{Exchange: queue.ExchangePlatformEvents, RoutingKey: usecase.TopicAssetListed, Handle: cases.ApplyAssetListing},
		{Exchange: queue.ExchangePlatformEvents, RoutingKey: usecase.TopicAssetDelisted, Handle: cases.ApplyAssetListing},
		{Exchange: queue.ExchangePlatformEvents, RoutingKey: usecase.TopicKYCReviewed, Handle: cases.ApplyKYCReviewed},
	})
	// Timeline anchoring results (spec §8); dispute-worker requests them.
	anchors := usecase.NewAnchorUsecase(store, cfg.AnchorRetryAfter, cfg.ExplorerURL)
	go rabbit.ConsumeForever(ctx, queue.AnchorQueue, []queue.Binding{
		{Exchange: queue.ExchangePlatformEvents, RoutingKey: usecase.TopicAnchorConfirmed, Handle: anchors.ApplyConfirmed},
		{Exchange: queue.ExchangePlatformEvents, RoutingKey: usecase.TopicAnchorFailed, Handle: anchors.ApplyFailed},
	})

	if devClock != nil {
		go rabbit.ConsumeForever(ctx, queue.DevQueue, []queue.Binding{
			{Exchange: queue.ExchangePlatformEvents, RoutingKey: usecase.TopicDevClockAdvanced, Handle: devClock.ApplyClockAdvanced},
		})
	}

	app := fiber.New(fiber.Config{
		AppName:               "dispute-service",
		DisableStartupMessage: true,
		BodyLimit:             64 << 10, // evidence files go to MinIO, never through here
	})
	app.Get("/health", func(c *fiber.Ctx) error {
		return c.JSON(fiber.Map{"status": "ok", "service": "dispute-service"})
	})
	// Prometheus scrape on the service port; the gateway never proxies it.
	app.Get("/metrics", handler.MetricsEndpoint)
	app.Use(handler.Metrics)
	(&handler.Handler{Cases: cases, Evidence: evidence, Reports: reports, Anchors: anchors, Limiter: limiter}).
		Register(app, goauth.InternalAuth(cfg.InternalHMACSecret),
			goauth.InternalAuth(cfg.InternalHMACSecret, goauth.InternalAuthOptions{Optional: true}))

	go func() {
		log.Printf("dispute-service listening on :%s", cfg.Port)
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
