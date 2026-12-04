// Command asset-worker runs the asset pipeline off the request path (spec v2
// §2): bundle verification, sealing originals, the outbox relay and cleanup.
package main

import (
	"context"
	"errors"
	"fmt"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/google/uuid"

	filescan "github.com/Tuanzeebee/Freelance-Digital/packages/go-filescan"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/config"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/db"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/metrics"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/officeclient"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/pdfclient"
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
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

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

	store, err := storage.New(storage.Config{
		Endpoint: cfg.MinIOEndpoint, PublicEndpoint: cfg.MinIOPublicEndpoint,
		AccessKey: cfg.MinIOAccessKey, SecretKey: cfg.MinIOSecretKey, UseSSL: cfg.MinIOUseSSL,
	})
	if err != nil {
		log.Fatalf("storage: %v", err)
	}

	assets := repository.NewAssetRepository(pool)
	worker := usecase.NewWorkerUsecase(assets, store, &filescan.Clamd{Addr: cfg.ClamdAddr},
		usecase.Buckets{Staging: cfg.BucketStaging, Originals: cfg.BucketOriginals},
		usecase.ZipLimits{MaxDeclaredBytes: cfg.MaxDeclaredBytes, MaxMemberBytes: cfg.MaxMemberBytes, MaxFiles: cfg.MaxFiles},
		cfg.KEK)
	// PE-1 evidence receipts (EVIDENCE_ENABLED): only this process holds the signing key.
	signingKey, kid, err := config.LoadEvidenceSigner(cfg)
	if err != nil {
		log.Fatalf("evidence: %v", err)
	}
	worker.PreviewEnabled = cfg.PreviewEnabled // sealing a new version supersedes the parent's previews
	var evidenceUC *usecase.EvidenceUsecase
	if signingKey != nil {
		evidenceUC = usecase.NewEvidenceUsecase(worker, assets, repository.NewEvidenceRepository(pool), signingKey, cfg.BuildSHA)
		worker.EvidenceEnabled = true
		log.Printf("evidence receipts on (key %s)", kid)
	}

	index := search.New(cfg.MeiliURL, cfg.MeiliKey)
	searchSync := usecase.NewSearchSync(assets, index)
	searchSync.SetSandbox(repository.NewSandboxRepository(pool))
	if len(os.Args) > 1 && os.Args[1] == "reindex" {
		n, err := searchSync.Reindex(ctx)
		if err != nil {
			log.Fatalf("reindex: %v", err)
		}
		log.Printf("reindexed %d listed assets", n)
		return
	}
	// Local demo data (scripts/seed_sandbox.py): prints "<content hash> <bytes> <files>".
	if len(os.Args) > 2 && os.Args[1] == "seal-demo" {
		id, err := uuid.Parse(os.Args[2])
		if err != nil {
			log.Fatalf("seal-demo: %v", err)
		}
		info, err := worker.SealDemoOriginal(ctx, repository.NewSandboxRepository(pool), id)
		if err != nil {
			log.Fatalf("seal-demo: %v", err)
		}
		if info != nil {
			fmt.Println(info.ContentHash, info.SizeBytes, info.FileCount)
		}
		return
	}
	if err := index.Setup(ctx); err != nil {
		log.Printf("search setup (search-sync will retry per event): %v", err)
	}

	// Transactional outbox → RabbitMQ (at-least-once; consumers dedupe).
	go queue.RunOutboxRelay(ctx, repository.NewOutboxRepository(pool), rabbit, time.Second)

	go func() {
		t := time.NewTicker(10 * time.Minute)
		defer t.Stop()
		for {
			if err := worker.Sweep(ctx, time.Now()); err != nil {
				log.Printf("sweep: %v", err)
			}
			if evidenceUC != nil { // backfill: 20 sealed assets without receipts per tick (B-5)
				if _, err := evidenceUC.Sweep(ctx); err != nil {
					log.Printf("evidence sweep: %v", err)
				}
			}
			select {
			case <-ctx.Done():
				return
			case <-t.C:
			}
		}
	}()

	rdb, err := redisx.New(ctx, cfg.RedisURL)
	if err != nil {
		log.Fatalf("redis: %v", err)
	}
	defer rdb.Close()
	tracker := redisx.NewTracker(rdb)
	if len(os.Args) > 1 && os.Args[1] == "rollup" {
		if err := usecase.Rollup(ctx, assets, tracker, searchSync, time.Now()); err != nil {
			log.Fatalf("rollup: %v", err)
		}
		log.Println("rollup done")
		return
	}
	go func() { // analytics rollup + popularity, hourly
		t := time.NewTicker(time.Hour)
		defer t.Stop()
		for {
			if err := usecase.Rollup(ctx, assets, tracker, searchSync, time.Now()); err != nil {
				log.Printf("rollup: %v", err)
			}
			select {
			case <-ctx.Done():
				return
			case <-t.C:
			}
		}
	}()

	// search-sync has its own queue so a long bundle scan never delays an
	// unlist from leaving the index (< 5 s). The DB is the source of truth;
	// events only say "look again".
	go func() {
		var bindings []queue.Binding
		for _, key := range []string{usecase.TopicAssetListed, usecase.TopicAssetDelisted, usecase.TopicAssetPriceChanged, usecase.TopicAssetUpdated} {
			bindings = append(bindings, queue.Binding{Exchange: queue.ExchangePlatformEvents, RoutingKey: key, Handle: searchSync.Handle})
		}
		rabbit.ConsumeForever(ctx, queue.SearchQueue, bindings)
	}()

	// Dispute re-checks (Module 06, ADR-006 Q11) on their own queue: a slow
	// re-scan never delays uploads or search-sync.
	go rabbit.ConsumeForever(ctx, queue.IntegrityQueue, []queue.Binding{
		{Exchange: queue.ExchangePlatformEvents, RoutingKey: usecase.TopicDisputeAnalysisRequested, Handle: worker.CheckIntegrity},
	})
	// Evidence receipts on their own queue: a 500 MB rescan never delays uploads.
	if evidenceUC != nil {
		anchor := usecase.NewEvidenceAnchor(repository.NewEvidenceRepository(pool), cfg.EvidenceAnchorRetry)
		go func() { // one Merkle root of new receipts per interval (spec §6)
			t := time.NewTicker(cfg.EvidenceAnchorInterval)
			defer t.Stop()
			for {
				if _, err := anchor.Run(ctx); err != nil {
					log.Printf("evidence anchor: %v", err)
				}
				select {
				case <-ctx.Done():
					return
				case <-t.C:
				}
			}
		}()
		go rabbit.ConsumeForever(ctx, queue.EvidenceQueue, []queue.Binding{
			{Exchange: queue.ExchangeAssetEvents, RoutingKey: usecase.TopicAssetEvidence, Handle: evidenceUC.Handle},
		})
	}

	// Previews (PE-1 Part C) on their own queue: a render never delays uploads or receipts.
	// Moderation verdicts come here too: READY issues nothing, but publish's P1_RENDER receipt
	// is signed in this process, the only one holding the evidence key.
	if cfg.PreviewEnabled {
		previewJob := usecase.NewPreviewJob(worker, assets, repository.NewPreviewRepository(pool), store, cfg.BucketMedia, true)
		previewJob.Evidence, previewJob.Keys = evidenceUC, redisx.NewPreviewKeys(rdb)
		previewJob.RetryAfter, previewJob.StuckAfter = cfg.ModerationRetryAfter, cfg.PreviewStuckAfter
		// Part D: pdf-renderer parses PDFs in its own container; 20 s per document there.
		previewJob.WithPDF(pdfclient.New(cfg.PDFRendererURL, &http.Client{Timeout: 60 * time.Second}), cfg.PreviewPDFEnabled)
		// PE-2: office-renderer converts in its own container; 60 s per document there.
		previewJob.WithOffice(officeclient.New(cfg.OfficeRendererURL, &http.Client{Timeout: 90 * time.Second}), cfg.PreviewOfficeEnabled)
		// PE-2 Part B: sites are copied (never run) into their own bucket; the sweep deletes them there.
		previewJob.WithSite(store, cfg.BucketPreviews, cfg.PreviewSiteEnabled)
		go func() {
			t := time.NewTicker(cfg.PreviewSweepInterval)
			defer t.Stop()
			for {
				select {
				case <-ctx.Done():
					return
				case <-t.C:
				}
				if _, err := previewJob.Sweep(ctx); err != nil {
					log.Printf("preview sweep: %v", err)
				}
			}
		}()
		go rabbit.ConsumeForever(ctx, queue.PreviewQueue, []queue.Binding{
			{Exchange: queue.ExchangeAssetEvents, RoutingKey: usecase.TopicAssetPreview, Handle: previewJob.Handle},
			{Exchange: queue.ExchangePlatformEvents, RoutingKey: usecase.TopicImageModeratedPreview, Handle: previewJob.HandleModerated},
		})
	}

	// Prometheus scrape endpoint (the worker has no other HTTP surface).
	metricsSrv := &http.Server{Addr: ":" + cfg.WorkerMetricsPort, Handler: metrics.Handler(), ReadHeaderTimeout: 5 * time.Second}
	go func() {
		if err := metricsSrv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Printf("metrics server: %v", err)
		}
	}()
	defer metricsSrv.Close()

	log.Println("asset-worker started")
	rabbit.ConsumeForever(ctx, queue.JobsQueue, []queue.Binding{
		{Exchange: queue.ExchangeAssetEvents, RoutingKey: usecase.TopicAssetProcess, Handle: worker.Process},
		{Exchange: queue.ExchangeAssetEvents, RoutingKey: usecase.TopicAssetFinalize, Handle: worker.Finalize},
	})
	log.Println("asset-worker stopped")
}
