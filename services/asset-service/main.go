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

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/config"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/db"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/handler"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/queue"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/redisx"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/repository"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/search"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/storage"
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

	store, err := storage.New(storage.Config{
		Endpoint: cfg.MinIOEndpoint, PublicEndpoint: cfg.MinIOPublicEndpoint,
		AccessKey: cfg.MinIOAccessKey, SecretKey: cfg.MinIOSecretKey, UseSSL: cfg.MinIOUseSSL,
	})
	if err != nil {
		log.Fatalf("storage: %v", err)
	}

	// --- Repositories & usecases
	assetRepo := repository.NewAssetRepository(pool)
	uploadUC := usecase.NewUploadUsecase(assetRepo, store,
		usecase.Buckets{Staging: cfg.BucketStaging, Originals: cfg.BucketOriginals}, cfg.MaxUploadBytes)
	if cfg.ReceiptPublicKeys != "" {
		keys, err := goauth.ParseReceiptPublicKeys(cfg.ReceiptPublicKeys)
		if err != nil {
			log.Fatalf("asset-service: GEN_RECEIPT_PUBLIC_KEYS: %v", err)
		}
		uploadUC.Drafts = repository.NewDraftRepository(assetRepo)
		uploadUC.Receipts = &goauth.ReceiptVerifier{Keys: keys, Audience: "asset-service"}
		uploadUC.WebBaseURL = cfg.WebBaseURL
	}
	statusUC := usecase.NewStatusUsecase(assetRepo)
	statusUC.EvidenceEnabled = cfg.EvidenceEnabled
	registrationUC := usecase.NewRegistrationUsecase(assetRepo, cfg.ExplorerBase)

	rdb, err := redisx.New(ctx, cfg.RedisURL)
	if err != nil {
		log.Fatalf("redis: %v", err)
	}
	defer rdb.Close()
	marketUC := usecase.NewMarketUsecase(assetRepo, search.New(cfg.MeiliURL, cfg.MeiliKey),
		redisx.NewListCache(rdb, 60*time.Second))
	limitUC := usecase.NewLimitUsecase(repository.NewLimitRepository(pool))
	marketUC.Limits = limitUC
	marketUC.SetSandbox(repository.NewSandboxRepository(pool))
	buckets := usecase.Buckets{Staging: cfg.BucketStaging, Originals: cfg.BucketOriginals}
	commerceUC := usecase.NewCommerceUsecase(assetRepo, store, buckets, cfg.KEK,
		redisx.NewDownloadTokens(rdb), redisx.NewTracker(rdb), cfg.ExplorerBase)
	commerceUC.Cache = redisx.NewListCache(rdb, 60*time.Second) // exclusive sales take assets off sale (ADR-050)
	imageUC := usecase.NewImageUsecase(assetRepo, store,
		usecase.ImageBuckets{Staging: cfg.BucketStaging, Media: cfg.BucketMedia},
		redisx.NewListCache(rdb, 60*time.Second), cfg.ModerationRetryAfter)

	// State machine consumer: detection + registry outcomes → Postgres. The
	// outbox relay runs in asset-worker.
	statusBindings := []queue.Binding{
		{Exchange: queue.ExchangeAssetEvents, RoutingKey: usecase.TopicDetectionCompleted, Handle: statusUC.ApplyDetection},
		{Exchange: queue.ExchangeAssetEvents, RoutingKey: usecase.TopicRegistryConfirmed, Handle: statusUC.ApplyRegistry},
		{Exchange: queue.ExchangeAssetEvents, RoutingKey: usecase.TopicAttestationIssued, Handle: registrationUC.ApplyAttestation},
		{Exchange: queue.ExchangePlatformEvents, RoutingKey: usecase.TopicPaymentCompleted, Handle: commerceUC.GrantFromPayment},
		{Exchange: queue.ExchangePlatformEvents, RoutingKey: usecase.TopicEscrowRefunded, Handle: commerceUC.RevokeFromRefund},
		// ADR-048 §7: plan limits for listing.
		{Exchange: queue.ExchangePlatformEvents, RoutingKey: usecase.TopicEntitlementChanged, Handle: limitUC.OnEntitlement},
		// Module 06 (ADR-006 Q8): violation review freezes.
		{Exchange: queue.ExchangePlatformEvents, RoutingKey: usecase.TopicViolationFrozen, Handle: marketUC.ApplyViolationFrozen},
		// ADR-055: a user deleting their account takes their listings off sale.
		{Exchange: queue.ExchangePlatformEvents, RoutingKey: usecase.TopicAccountDeletionRequested, Handle: marketUC.ApplyAccountDeletion},
		// ADR-054: listings of sandbox accounts leave the public marketplace.
		{Exchange: queue.ExchangePlatformEvents, RoutingKey: usecase.TopicSandboxChanged, Handle: marketUC.ApplySandboxChanged},
		{Exchange: queue.ExchangePlatformEvents, RoutingKey: usecase.TopicViolationUnfrozen, Handle: marketUC.ApplyViolationUnfrozen},
		{Exchange: queue.ExchangePlatformEvents, RoutingKey: usecase.TopicViolationEnforced, Handle: marketUC.ApplyViolationEnforced},
		{Exchange: queue.ExchangePlatformEvents, RoutingKey: usecase.TopicViolationRestored, Handle: marketUC.ApplyViolationRestored},
		// ADR-035: NSFW verdicts on preview images.
		{Exchange: queue.ExchangePlatformEvents, RoutingKey: usecase.TopicImageModeratedAsset, Handle: imageUC.HandleModerated},
	}
	if cfg.EvidenceEnabled { // PE-1: anchor results of evidence batches (other services' batches are ignored)
		marketUC.SetEvidence(repository.NewEvidenceRepository(pool), cfg.EvidencePublicKeys, cfg.ExplorerBase)
		anchorUC := usecase.NewEvidenceAnchor(repository.NewEvidenceRepository(pool), cfg.EvidenceAnchorRetry)
		statusBindings = append(statusBindings,
			queue.Binding{Exchange: queue.ExchangePlatformEvents, RoutingKey: usecase.TopicAnchorConfirmed, Handle: anchorUC.ApplyConfirmed},
			queue.Binding{Exchange: queue.ExchangePlatformEvents, RoutingKey: usecase.TopicAnchorFailed, Handle: anchorUC.ApplyFailed})
	}
	go publisher.ConsumeForever(ctx, queue.StatusQueue, statusBindings)
	// Images still pending moderation are asked for again (lost message,
	// ai-service down). Replicas may overlap: each image is re-checked under
	// its row lock, so one request goes out per period.
	go func() {
		t := time.NewTicker(cfg.ModerationRetryAfter)
		defer t.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-t.C:
				if _, err := imageUC.SweepPending(ctx); err != nil {
					log.Printf("image moderation sweep: %v", err)
				}
			}
		}
	}()

	// --- HTTP
	app := fiber.New(fiber.Config{
		AppName:               "asset-service",
		DisableStartupMessage: true,
		BodyLimit:             64 << 10, // JSON only: bundles go straight to MinIO
	})
	app.Get("/health", func(c *fiber.Ctx) error {
		return c.JSON(fiber.Map{"status": "ok", "service": "asset-service"})
	})
	app.Get("/metrics", handler.MetricsEndpoint)
	app.Use(handler.Metrics)

	requireIdentity := goauth.InternalAuth(cfg.InternalHMACSecret)
	optionalIdentity := goauth.InternalAuth(cfg.InternalHMACSecret, goauth.InternalAuthOptions{Optional: true})
	handler.NewAssetHandler(handler.Usecases{
		Uploads: uploadUC, Registration: registrationUC, Market: marketUC,
		Commerce: commerceUC, Moderation: usecase.NewModerationUsecase(assetRepo), Images: imageUC,
		Cart:   usecase.NewCartUsecase(assetRepo, repository.NewCartRepository(pool)),
		Limits: limitUC,
		Previews: usecase.NewPreviewUsecase(assetRepo, repository.NewPreviewRepository(pool), cfg.PreviewEnabled).
			WithServing(redisx.NewPreviewKeys(rdb), store, cfg.BucketMedia). // PE-1 Part C: 404 while the flag is off
			WithPDF(cfg.PreviewPDFEnabled).                                  // Part D: pdf hidden while off
			WithOffice(cfg.PreviewOfficeEnabled).                            // PE-2: office hidden while off (or pdf off)
			WithSite(cfg.PreviewSiteEnabled).                                // PE-2 Part B: sites hidden while off
			WithSiteSessions(store, cfg.BucketPreviews, cfg.PreviewSiteKey, cfg.PreviewSiteURL),
	}, redisx.NewRateLimiter(rdb)).Register(app, requireIdentity, optionalIdentity)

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
