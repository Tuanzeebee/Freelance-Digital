// escrow-worker runs escrow-service's background jobs: the outbox relay,
// payment expiry, claim-window auto-complete, holdback release and anchoring.
package main

import (
	"context"
	"log"
	"net/http"
	"os/signal"
	"syscall"
	"time"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/config"
	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/db"
	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/metrics"
	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/provider"
	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/queue"
	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/repository"
	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/usecase"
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

	store := repository.NewStore(pool)
	if cfg.DevRoutes() { // same demo clock as escrow-service (ADR-038 D6)
		usecase.Clock = usecase.NewDevClock(store).Now
	}
	orders := usecase.NewOrderUsecase(store,
		provider.NewSandbox(cfg.SandboxSecret, cfg.VietQRBankBIN, cfg.VietQRAccountNo, cfg.VietQRAccountName),
		usecase.OrderSettings{FeeBps: cfg.FeeBps, QRTTL: cfg.QRTTL, WalletTTL: cfg.WalletTTL, ChainID: cfg.ChainID, Treasury: cfg.Treasury,
			RiskHoldbackBps: cfg.RiskHoldbackBps,
			Sandbox:         usecase.SandboxSettings{Enabled: cfg.SandboxEnabled, ChainID: cfg.SandboxChainID, Contract: cfg.EscrowContract}})

	settle := usecase.NewSettleUsecase(store, cfg.ReserveBps)
	settle.SetClaimDays(cfg.PostReleaseClaimDays)
	payouts := usecase.NewPayoutUsecase(store, cfg.DataKey)

	go every(ctx, 15*time.Second, "expire", func(ctx context.Context) (int, error) { return orders.ExpireDue(ctx) })
	go every(ctx, time.Minute, "auto-complete", func(ctx context.Context) (int, error) { return settle.AutoCompleteDue(ctx) })
	go every(ctx, 5*time.Minute, "holdback-release", func(ctx context.Context) (int, error) { return payouts.ReleaseDueHoldbacks(ctx) })
	go every(ctx, cfg.AnchorInterval, "anchor", usecase.NewAnchorUsecase(store, cfg.AnchorRetryAfter, cfg.ExplorerURL).Run)

	// ADR-054: unpaid contract orders are looked up on chain, so one funds even
	// if the buyer closed the browser; payouts and refunds go to the relayer.
	if cfg.SandboxEnabled {
		go every(ctx, 15*time.Second, "escrow-sweep", usecase.NewQuoteUsecase(store).Sweep)
		go every(ctx, 15*time.Second, "chain-settle", usecase.NewChainSettleUsecase(store).Run)
		go every(ctx, time.Minute, "topup-expire", usecase.NewTopupUsecase(store, usecase.TopupSettings{}).ExpireDue)
	}

	// ADR-038 D5: VND payouts through the escrow provider (refunds stay manual
	// until Checkpoint 2B). manual = nothing runs, the admin marks payouts.
	if p := provider.New(cfg.EscrowProvider, store); p != nil {
		exec := usecase.NewExecutorUsecase(store, p, usecase.ExecutorSettings{Provider: cfg.EscrowProvider,
			CallTimeout: cfg.ProviderCallTimeout, Lease: cfg.ProviderLease, MaxSends: cfg.ProviderMaxSends, MaxLookups: cfg.ProviderMaxLookups})
		go every(ctx, 10*time.Second, "provider-executor", exec.Run)
		log.Printf("escrow provider %s: executor on", cfg.EscrowProvider)
	}

	// Ops gauges come from the DB at scrape time, so any replica reports the
	// same numbers and nothing drifts between scrapes.
	metrics.BeforeScrape(func() {
		c, cancel := context.WithTimeout(ctx, 3*time.Second)
		defer cancel()
		st, err := store.OpsStats(c)
		if err != nil {
			metrics.OpsScrapeErrors.Inc()
			log.Printf("metrics: %v", err)
			return
		}
		if na, unk, err := store.ProviderCommandStats(c); err == nil {
			metrics.ProviderCommandsNeedAdmin.Set(float64(na))
			metrics.ProviderCommandsUnknown.Set(float64(unk))
		} else {
			metrics.OpsScrapeErrors.Inc()
		}
		for g, v := range map[*metrics.Gauge]float64{
			metrics.Unmatched: float64(st.Unmatched), metrics.AnchorFailed: float64(st.AnchorFailed),
			metrics.PayoutsScheduled: float64(st.PayoutsScheduled), metrics.RefundsRequested: float64(st.RefundsRequested),
			metrics.HoldbacksOverdue: float64(st.HoldbacksOverdue), metrics.ClaimWindowOverdue: float64(st.ClaimWindowOverdue),
			metrics.OutboxBacklog: float64(st.OutboxBacklog), metrics.AnchorLag: st.AnchorLag,
			metrics.PayoutOldest: st.PayoutOldest, metrics.RefundOldest: st.RefundOldest,
		} {
			g.Set(v)
		}
	})
	metricsSrv := &http.Server{Addr: ":" + cfg.WorkerMetricsPort, Handler: metrics.Handler(), ReadHeaderTimeout: 5 * time.Second}
	go func() {
		if err := metricsSrv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			log.Printf("metrics server: %v", err)
		}
	}()
	defer metricsSrv.Close()

	log.Println("escrow-worker started")
	queue.RunOutboxRelay(ctx, store, rabbit, time.Second)
	log.Println("escrow-worker stopped")
}

// every runs job on a fixed interval until ctx ends; a failing round is
// logged and retried next tick (every job is idempotent).
func every(ctx context.Context, interval time.Duration, name string, job func(context.Context) (int, error)) {
	t := time.NewTicker(interval)
	defer t.Stop()
	for {
		n, err := job(ctx)
		metrics.JobItems.Add(float64(n), name)
		if err != nil {
			metrics.JobRuns.Inc(name, "error")
			log.Printf("%s: %v", name, err)
		} else {
			metrics.JobRuns.Inc(name, "ok")
			if n > 0 {
				log.Printf("%s: %d done", name, n)
			}
		}
		select {
		case <-ctx.Done():
			return
		case <-t.C:
		}
	}
}
