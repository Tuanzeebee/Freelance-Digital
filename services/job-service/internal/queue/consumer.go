package queue

import (
	"context"
	"errors"
	"fmt"
	"log"
	"time"

	amqp "github.com/rabbitmq/amqp091-go"
)

// Anchoring routing keys on ExchangePlatformEvents (blockchain-service internal/anchor). The anchor
// key is shared by escrow, disputes and jobs; each service ignores the batch ids it does not own.
const (
	TopicAnchorRequested = "anchor.requested"
	TopicAnchorConfirmed = "anchor.confirmed"
	TopicAnchorFailed    = "anchor.failed"

	// AnchorQueue receives blockchain-service's anchor results, and ai-service's image verdicts.
	AnchorQueue = "job-service.anchors"

	// Image moderation (ADR-035): requests to ai-service and its verdicts on job images.
	TopicImageModerate     = "image.moderate"
	TopicImageModeratedJob = "image.moderated.job"

	// Persisted matching (ADR-058): requests to ai-service; best effort, like image.moderate.
	TopicMatchRequested = "job.match_requested"
)

// ErrPermanent marks a message no retry can process (bad payload): it is acknowledged and dropped.
var ErrPermanent = errors.New("permanent failure")

// Mandatory reports whether the relay publishes routingKey as mandatory. A job.* event must reach its
// consumer, so an unroutable one stays in the outbox (HANDOVER rule 30). An anchor request is best
// effort: a stack without blockchain-service would otherwise hold every later job event behind it,
// and a lost request costs only time, because the batch is requested again after ANCHOR_RETRY_AFTER.
// An image moderation request is the same: the image stays pending and is asked about again after
// MODERATION_RETRY_AFTER. A matching request is the same: the job's result stays pending and the
// page offers "Retry" (ADR-058).
func Mandatory(routingKey string) bool {
	return routingKey != TopicAnchorRequested && routingKey != TopicImageModerate && routingKey != TopicMatchRequested
}

// Disposition is what the consumer does with a message after its handler ran.
type Disposition int

const (
	Ack     Disposition = iota // processed, or permanently unprocessable
	Requeue                    // transient failure, first delivery
	Drop                       // transient failure after a redelivery: the batch retry covers it
)

// Decide maps a handler outcome onto a disposition.
func Decide(err error, redelivered bool) Disposition {
	switch {
	case err == nil, errors.Is(err, ErrPermanent):
		return Ack
	case !redelivered:
		return Requeue
	default:
		return Drop
	}
}

// Handler processes one message body.
type Handler func(ctx context.Context, body []byte) error

// RunConsumer keeps queue AnchorQueue bound to the keys of handlers on ExchangePlatformEvents and
// dispatches messages to them until ctx is cancelled, reconnecting after the broker goes away.
func RunConsumer(ctx context.Context, url string, handlers map[string]Handler) {
	for {
		err := consume(ctx, url, handlers)
		if ctx.Err() != nil {
			return
		}
		log.Printf("consumer %s stopped, reconnecting: %v", AnchorQueue, err)
		select {
		case <-ctx.Done():
			return
		case <-time.After(3 * time.Second):
		}
	}
}

func consume(ctx context.Context, url string, handlers map[string]Handler) error {
	conn, err := amqp.DialConfig(url, amqp.Config{Dial: amqp.DefaultDial(dialTimeout)})
	if err != nil {
		return errors.New("queue.consume: dial failed") // never the URL: it holds the broker password
	}
	defer conn.Close()
	ch, err := conn.Channel()
	if err != nil {
		return fmt.Errorf("queue.consume: channel: %w", err)
	}
	if err := ch.ExchangeDeclare(ExchangePlatformEvents, "topic", true, false, false, false, nil); err != nil {
		return fmt.Errorf("queue.consume: declare exchange: %w", err)
	}
	if _, err := ch.QueueDeclare(AnchorQueue, true, false, false, false, nil); err != nil {
		return fmt.Errorf("queue.consume: declare queue: %w", err)
	}
	for key := range handlers {
		if err := ch.QueueBind(AnchorQueue, key, ExchangePlatformEvents, false, nil); err != nil {
			return fmt.Errorf("queue.consume: bind %s: %w", key, err)
		}
	}
	if err := ch.Qos(8, 0, false); err != nil {
		return fmt.Errorf("queue.consume: qos: %w", err)
	}
	msgs, err := ch.Consume(AnchorQueue, "", false, false, false, false, nil)
	if err != nil {
		return fmt.Errorf("queue.consume: consume: %w", err)
	}
	for {
		select {
		case <-ctx.Done():
			return nil
		case m, ok := <-msgs:
			if !ok {
				return errors.New("queue.consume: delivery channel closed")
			}
			h, known := handlers[m.RoutingKey]
			if !known {
				_ = m.Ack(false)
				continue
			}
			err := h(ctx, m.Body)
			switch Decide(err, m.Redelivered) {
			case Ack:
				if err != nil {
					log.Printf("consumer %s: dropping %s: %v", AnchorQueue, m.RoutingKey, err)
				}
				_ = m.Ack(false)
			case Requeue:
				log.Printf("consumer %s: %s failed, requeue: %v", AnchorQueue, m.RoutingKey, err)
				_ = m.Nack(false, true)
			case Drop:
				log.Printf("consumer %s: %s failed again, dropped (the batch is requested again): %v", AnchorQueue, m.RoutingKey, err)
				_ = m.Ack(false)
			}
		}
	}
}
