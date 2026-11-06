// dispute-worker runs dispute-service's background jobs: the outbox relay and
// the case deadlines (no answer → analysis → review; appeal window → CLOSED).
package main

import (
	"context"
	"log"
	"net/http"
	"os/signal"
	"syscall"
	"time"

	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/config"
	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/db"
	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/eip712"
	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/metrics"
	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/queue"
	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/repository"
	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/usecase"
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
	if cfg.DevClock { // deadlines follow the demo clock (01_DESIGN §5); dispute-service stores the offset
		usecase.Clock = usecase.NewDevClock(store).Now
	}
	cases := usecase.NewCaseUsecase(store, usecase.CaseSettings{ResponseWindow: cfg.ResponseWindow,
		AnalysisTimeout: cfg.AnalysisTimeout, ReviewSLA: cfg.ReviewSLA, AppealWindow: cfg.AppealWindow,
		ClaimTTL: cfg.ClaimTTL, ModeratorMaxVND: cfg.ModeratorMaxVND, FreezeMax: cfg.FreezeMax,
		InfoWindow: cfg.InfoWindow, StrikeTTL: cfg.StrikeTTL, TierStrikes: cfg.TierStrikes, SuspendStrikes: cfg.SuspendStrikes,
		RequireSignature: cfg.RequireDecisionSignature, Domains: eip712.NewDomains(cfg.EIP712ChainID, cfg.AppEnv)})
	// Deadlines: response → analysis → review, info requests, appeal window →
	// CLOSED (money), and violation freezes that ran out (unfreeze + escalate).
	go every(ctx, 10*time.Second, "deadlines", cases.AdvanceDue)
	// Case events → Merkle root → anchor.requested (spec §8); every job also
	// runs once at start.
	go every(ctx, cfg.AnchorInterval, "anchor", usecase.NewAnchorUsecase(store, cfg.AnchorRetryAfter, cfg.ExplorerURL).Run)

	// Ops gauges come from the DB at scrape time, so any replica reports the
	// same numbers (spec §14 Phase 9: SLA, backlog, AI agreement).
	metrics.BeforeScrape(func() {
		c, cancel := context.WithTimeout(ctx, 3*time.Second)
		defer cancel()
		st, err := store.OpsStats(c, usecase.Clock())
		if err != nil {
			metrics.OpsScrapeErrors.Inc()
			log.Printf("metrics: %v", err)
			return
		}
		for status, n := range st.Open {
			metrics.Backlog.Set(float64(n), status)
		}
		for g, v := range map[*metrics.Gauge]float64{
			metrics.SLAOverdue: float64(st.SLAOverdue), metrics.OldestOverdue: st.OldestOverdue,
			metrics.Frozen: float64(st.Frozen), metrics.AIComparable: float64(st.AIComparable),
			metrics.AIAgreement: st.AIAgreement, metrics.AnchorLag: st.AnchorLag,
			metrics.AnchorFailed: float64(st.AnchorFailed), metrics.OutboxBacklog: float64(st.OutboxBacklog),
		} {
			g.Set(v)
		}
		for state, n := range st.ArbiterWallets {
			metrics.ArbiterWallets.Set(float64(n), state)
		}
	})
	metricsSrv := &http.Server{Addr: ":" + cfg.WorkerMetricsPort, Handler: metrics.Handler(), ReadHeaderTimeout: 5 * time.Second}
	go func() {
		if err := metricsSrv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			log.Printf("metrics server: %v", err)
		}
	}()
	defer metricsSrv.Close()

	log.Println("dispute-worker started")
	queue.RunOutboxRelay(ctx, store, rabbit, time.Second)
	log.Println("dispute-worker stopped")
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
