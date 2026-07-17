package event

import (
	"context"
	"log"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/repository"
)

// Worker drains the auth_outbox table into RabbitMQ. Rows stay unpublished
// (and are retried on the next tick) whenever the broker is unreachable, so
// no event is ever lost — at-least-once delivery.
type Worker struct {
	outbox   repository.OutboxRepository
	pub      *Publisher
	interval time.Duration
	batch    int
}

// NewWorker builds a Worker polling every interval (spec §9: 1s).
func NewWorker(outbox repository.OutboxRepository, pub *Publisher, interval time.Duration) *Worker {
	if interval <= 0 {
		interval = time.Second
	}
	return &Worker{outbox: outbox, pub: pub, interval: interval, batch: 100}
}

// Run blocks until ctx is cancelled. Call in a goroutine.
func (w *Worker) Run(ctx context.Context) {
	ticker := time.NewTicker(w.interval)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			w.drain(ctx)
		}
	}
}

func (w *Worker) drain(ctx context.Context) {
	events, err := w.outbox.FetchUnpublished(ctx, w.batch)
	if err != nil {
		log.Printf("outbox: fetch failed: %v", err)
		return
	}
	if len(events) == 0 {
		return
	}
	published := make([]uuid.UUID, 0, len(events))
	for _, e := range events {
		if err := w.pub.Publish(ctx, e.RoutingKey, e.Payload); err != nil {
			log.Printf("outbox: publish %s (%s) failed, will retry: %v", e.ID, e.RoutingKey, err)
			break // keep ordering; retry from this row next tick
		}
		published = append(published, e.ID)
	}
	if len(published) > 0 {
		if err := w.outbox.MarkPublished(ctx, published); err != nil {
			// Rows will be re-published next tick — consumers must be idempotent.
			log.Printf("outbox: mark published failed: %v", err)
		}
	}
}
