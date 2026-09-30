package queue

import (
	"context"
	"log"
	"time"

	"github.com/google/uuid"
)

// OutboxStore is the slice of the outbox repository the relay needs.
type OutboxStore interface {
	PublishPending(ctx context.Context, batch int,
		publish func(id uuid.UUID, exchange, routingKey string, payload []byte) error) (int, error)
}

// RunOutboxRelay drains the outbox every interval until ctx is cancelled.
// A full batch triggers an immediate next round so backlogs clear quickly.
func RunOutboxRelay(ctx context.Context, store OutboxStore, pub Publisher, interval time.Duration) {
	const batch = 100
	t := time.NewTicker(interval)
	defer t.Stop()
	for {
		n, err := store.PublishPending(ctx, batch, func(id uuid.UUID, exchange, key string, payload []byte) error {
			return pub.Publish(ctx, exchange, key, payload, id.String())
		})
		if err != nil {
			log.Printf("outbox relay: %v", err)
		}
		if n == batch && err == nil {
			continue
		}
		select {
		case <-ctx.Done():
			return
		case <-t.C:
		}
	}
}
