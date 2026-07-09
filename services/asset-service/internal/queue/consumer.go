package queue

import (
	"context"
	"fmt"
	"log"
)

const statusQueue = "asset-service.status"

// Handler processes one event payload for a routing key.
type Handler func(ctx context.Context, payload []byte) error

// ConsumeStatusEvents binds the status queue to the given routing keys and
// dispatches each message to its handler until ctx is cancelled. Handler
// errors are logged and the message acked — the detection report itself is
// the source of truth and re-delivery cannot fix a bad payload.
func (p *rabbitPublisher) ConsumeStatusEvents(ctx context.Context, handlers map[string]Handler) error {
	ch, err := p.channel()
	if err != nil {
		return err
	}
	if err := ch.Qos(1, 0, false); err != nil {
		return fmt.Errorf("queue.ConsumeStatusEvents: qos: %w", err)
	}
	q, err := ch.QueueDeclare(statusQueue, true, false, false, false, nil)
	if err != nil {
		return fmt.Errorf("queue.ConsumeStatusEvents: declare queue: %w", err)
	}
	for key := range handlers {
		if err := ch.QueueBind(q.Name, key, ExchangeAssetEvents, false, nil); err != nil {
			return fmt.Errorf("queue.ConsumeStatusEvents: bind %s: %w", key, err)
		}
	}
	msgs, err := ch.Consume(q.Name, "", false, false, false, false, nil)
	if err != nil {
		return fmt.Errorf("queue.ConsumeStatusEvents: consume: %w", err)
	}
	log.Printf("status consumer bound to %s (%d routing keys)", ExchangeAssetEvents, len(handlers))

	for {
		select {
		case <-ctx.Done():
			return nil
		case msg, ok := <-msgs:
			if !ok {
				return fmt.Errorf("queue.ConsumeStatusEvents: channel closed")
			}
			if h, found := handlers[msg.RoutingKey]; found {
				if err := h(ctx, msg.Body); err != nil {
					log.Printf("status event %s: %v", msg.RoutingKey, err)
				}
			}
			_ = msg.Ack(false)
		}
	}
}
