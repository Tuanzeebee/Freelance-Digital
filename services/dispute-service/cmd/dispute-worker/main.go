// dispute-worker runs dispute-service's background jobs: the outbox relay and
// the case deadlines (no answer → analysis → review; appeal window → CLOSED).
package main

import (
	"context"
	"log"
	"os/signal"
	"syscall"
	"time"

	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/config"
	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/db"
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
	cases := usecase.NewCaseUsecase(store, usecase.CaseSettings{ResponseWindow: cfg.ResponseWindow,
		AnalysisTimeout: cfg.AnalysisTimeout, ReviewSLA: cfg.ReviewSLA, AppealWindow: cfg.AppealWindow,
		ClaimTTL: cfg.ClaimTTL, ModeratorMaxVND: cfg.ModeratorMaxVND, FreezeMax: cfg.FreezeMax,
		InfoWindow: cfg.InfoWindow, StrikeTTL: cfg.StrikeTTL, TierStrikes: cfg.TierStrikes, SuspendStrikes: cfg.SuspendStrikes})
	// Deadlines: response → analysis → review, info requests, appeal window →
	// CLOSED (money), and violation freezes that ran out (unfreeze + escalate).
	go every(ctx, 10*time.Second, "deadlines", cases.AdvanceDue)
	// Case events → Merkle root → anchor.requested (spec §8); every job also
	// runs once at start.
	go every(ctx, cfg.AnchorInterval, "anchor", usecase.NewAnchorUsecase(store, cfg.AnchorRetryAfter, cfg.ExplorerURL).Run)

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
		if n, err := job(ctx); err != nil {
			log.Printf("%s: %v", name, err)
		} else if n > 0 {
			log.Printf("%s: %d done", name, n)
		}
		select {
		case <-ctx.Done():
			return
		case <-t.C:
		}
	}
}
