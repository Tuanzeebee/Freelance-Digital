package queue

import (
	"context"
	"log"
	"time"

	"github.com/google/uuid"
)

// Publisher publishes one message to an exchange. messageID is the outbox row id, so consumers
// can dedupe redeliveries.
type Publisher interface {
	Publish(ctx context.Context, exchange, routingKey string, body []byte, messageID string) error
}

// OutboxStore is the slice of the outbox repository the relay needs.
type OutboxStore interface {
	PublishPending(ctx context.Context, batch int,
		publish func(id uuid.UUID, exchange, routingKey string, payload []byte) error) (int, error)
}

// errorBackoff is how long the relay waits after a failed round (broker or database down). A
// variable only so tests can shorten it.
var errorBackoff = 5 * time.Second

// RunOutboxRelay drains the outbox every interval until ctx is cancelled. A full batch triggers
// an immediate next round so backlogs clear quickly; a failed round waits errorBackoff instead.
func RunOutboxRelay(ctx context.Context, store OutboxStore, pub Publisher, interval time.Duration) {
	const batch = 100
	for {
		n, err := store.PublishPending(ctx, batch, func(id uuid.UUID, exchange, key string, payload []byte) error {
			return pub.Publish(ctx, exchange, key, payload, id.String())
		})
		wait := interval
		if err != nil {
			log.Printf("outbox relay: %v", err)
			wait = errorBackoff
		} else if n == batch {
			continue
		}
		select {
		case <-ctx.Done():
			return
		case <-time.After(wait):
		}
	}
}
