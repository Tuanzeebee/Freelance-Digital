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
	jobs.WebBaseURL = cfg.WebBaseURL
	if cfg.ReceiptPublicKeys != "" {
		keys, err := goauth.ParseReceiptPublicKeys(cfg.ReceiptPublicKeys)
		if err != nil {
			log.Fatalf("job-service: GEN_RECEIPT_PUBLIC_KEYS: %v", err)
		}
		jobs.Receipts = &goauth.ReceiptVerifier{Keys: keys, Audience: "job-service"}
	}
	files := usecase.NewAttachmentUsecase(store, blob, &filescan.Clamd{Addr: cfg.ClamdAddr, Timeout: 2 * time.Minute},
		usecase.AttachmentSettings{StagingBucket: cfg.StagingBucket, AttachBucket: cfg.AttachBucket,
			MaxBytes: cfg.AttachMaxBytes, MaxFiles: cfg.AttachMaxFiles, UploadTTL: cfg.UploadTTL,
			RescanAfter: cfg.RescanAfter, StrikeWindow: cfg.StrikeWindow, StrikeLimit: cfg.StrikeLimit, DataKey: cfg.DataKey,
			ModerationRetryAfter: cfg.ModerationRetryAfter, RetentionDryRun: cfg.RetentionDryRun,
			PendingFileRetention: cfg.PendingFileRetention, DeliveryRetention: cfg.DeliveryRetention})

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

	// Hash chain + anchoring (spec 2026-10-21-dot2 D13–D14): a round at start, then every AnchorInterval;
	// anchor results come back on job-service.anchors.
	chain := usecase.NewChainUsecase(store, cfg.AnchorRetryAfter, cfg.ExplorerURL)
	anchorDone := make(chan struct{})
	go func() {
		defer close(anchorDone)
		for {
			if n, err := chain.Run(ctx); err != nil {
				log.Printf("anchor round: %v", err)
			} else if n > 0 {
				log.Printf("anchor round: %d batch(es) requested", n)
			}
			select {
			case <-ctx.Done():
				return
			case <-time.After(cfg.AnchorInterval):
			}
		}
	}()
	// Plan limits (ADR-048 §7, D12): publish and reopen check the client's limit; open jobs stay open.
	limits := usecase.NewLimitUsecase(store)
	jobs.Limits = limits
	// Reminder round (plan 2026-10-22-dot3-phan-c, Q10): every ReminderInterval, safe on many pods.
	reminders := usecase.NewReminderUsecase(store, usecase.ReminderTimings{PlanAfter: cfg.ReminderPlanAfter,
		OverdueAfter: cfg.ReminderOverdueAfter, FinalAfter: cfg.ReminderFinalAfter, MilestoneBefore: cfg.ReminderMilestoneBefore,
		ReviewBefore: cfg.ReviewReminderBefore})
	// Auto-acceptance runs right after it (delivery Phase 2): only templates with the clause; none today.
	autoAccept := usecase.NewContractUsecase(store)
	reminderDone := make(chan struct{})
	go func() {
		defer close(reminderDone)
		for {
			if n, err := reminders.Run(ctx); err != nil {
				log.Printf("reminder round: %v", err)
			} else if n > 0 {
				log.Printf("reminder round: %d reminder(s) sent", n)
			}
			if n, err := autoAccept.AutoAccept(ctx); err != nil {
				log.Printf("auto-accept round: %v", err)
			} else if n > 0 {
				log.Printf("auto-accept round: %d delivery(ies) accepted", n)
			}
			select {
			case <-ctx.Done():
				return
			case <-time.After(cfg.ReminderInterval):
			}
		}
	}()
	// Image moderation sweep (ADR-035): images still pending after ModerationRetryAfter are asked about again.
	sweepDone := make(chan struct{})
	go func() {
		defer close(sweepDone)
		for {
			select {
			case <-ctx.Done():
				return
			case <-time.After(cfg.ModerationRetryAfter):
			}
			if n, err := files.SweepPending(ctx, time.Now().UTC()); err != nil {
				log.Printf("moderation sweep: %v", err)
			} else if n > 0 {
				log.Printf("moderation sweep: %d image(s) sent again", n)
			}
		}
	}()
	// Retention round (D13): every RetentionInterval, safe on many pods; a dry run only logs counts.
	retentionDone := make(chan struct{})
	go func() {
		defer close(retentionDone)
		for {
			if r, err := files.Retention(ctx, time.Now().UTC()); err != nil {
				log.Printf("retention round: %v", err)
			} else if r.DryRun && r.Due.Unsubmitted+r.Due.Delivered > 0 {
				log.Printf("retention dry run: would remove %d unsubmitted delivery file(s) (%d bytes) and purge %d delivered file(s) (%d bytes)",
					r.Due.Unsubmitted, r.Due.UnsubmittedBytes, r.Due.Delivered, r.Due.DeliveredBytes)
			} else if r.Removed+r.Purged > 0 {
				log.Printf("retention round: %d unsubmitted delivery file(s) removed, %d delivered file(s) purged", r.Removed, r.Purged)
			}
			select {
			case <-ctx.Done():
				return
			case <-time.After(cfg.RetentionInterval):
			}
		}
	}()
	go queue.RunConsumer(ctx, cfg.RabbitURL, map[string]queue.Handler{
		queue.TopicAnchorConfirmed:            chain.ApplyConfirmed,
		queue.TopicAnchorFailed:               chain.ApplyFailed,
		queue.TopicImageModeratedJob:          files.HandleModerated,
		usecase.TopicEntitlementChanged:       limits.OnEntitlement,
		usecase.TopicAccountDeletionRequested: jobs.OnAccountDeletion,
		usecase.TopicMatched:                  jobs.OnJobMatched, // ADR-058
	})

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
	h := handler.New(jobs, files, proposals, invitations, redisx.NewRateLimiter(rdb))
	h.Contracts, h.Chain, h.Boards = usecase.NewContractUsecase(store), chain, usecase.NewBoardUsecase(store)
	h.Limits = limits
	h.Register(app, goauth.InternalAuth(cfg.InternalHMACSecret),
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
	cancel() // stop the relay and the rounds before the deferred pool and publisher close under them
	for name, done := range map[string]chan struct{}{"outbox relay": relayDone, "anchor rounds": anchorDone,
		"reminder rounds": reminderDone, "moderation sweep": sweepDone, "retention rounds": retentionDone} {
		select {
		case <-done:
		case <-time.After(10 * time.Second):
			log.Printf("%s did not stop in time", name)
		}
	}
}
