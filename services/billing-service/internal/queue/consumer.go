package queue

import (
	"context"
	"errors"
	"fmt"
	"log"
	"time"

	amqp "github.com/rabbitmq/amqp091-go"
)

// EventsQueue is billing-service's durable queue on ExchangePlatformEvents.
const EventsQueue = "billing-service.events"

// Routing keys billing-service consumes.
const (
	TopicAccountRegistered   = "auth.account.registered"
	TopicKYCReviewed         = "profile.kyc_reviewed"
	TopicProfileCompleteness = "profile.completeness"
	// TopicPaymentReceived: escrow-service hands over a bank transfer with a PVS code (ADR-048 §3).
	TopicPaymentReceived = "billing.payment.received"
)

// ErrPermanent marks a message no retry can process (bad payload): it is acknowledged and dropped.
var ErrPermanent = errors.New("permanent failure")

// Mandatory reports whether the relay publishes routingKey as mandatory. Unlike job-service, no
// billing event is: billing.entitlement.changed and the notification events have consumers that
// ship in later parts of the plan (asset-, job-, notification-service), and a mandatory event with
// no bound queue would hold every later billing event in the outbox. Consumers declare durable
// queues, so once they run nothing is lost; asset- and job-service also fall back to the Free base
// limit when they have no entitlement row (ADR-048 §7).
func Mandatory(string) bool { return false }

// Disposition is what the consumer does with a message after its handler ran.
type Disposition int

const (
	Ack     Disposition = iota // processed, or permanently unprocessable
	Requeue                    // transient failure, first delivery
	Drop                       // transient failure after a redelivery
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

// Handler processes one message body. Handlers must be idempotent: a lost ack redelivers.
type Handler func(ctx context.Context, body []byte) error

// RunConsumer keeps EventsQueue bound to the keys of handlers on ExchangePlatformEvents and
// dispatches messages to them until ctx is cancelled, reconnecting after the broker goes away.
func RunConsumer(ctx context.Context, url string, handlers map[string]Handler) {
	for {
		err := consume(ctx, url, handlers)
		if ctx.Err() != nil {
			return
		}
		log.Printf("consumer %s stopped, reconnecting: %v", EventsQueue, err)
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
	if _, err := ch.QueueDeclare(EventsQueue, true, false, false, false, nil); err != nil {
		return fmt.Errorf("queue.consume: declare queue: %w", err)
	}
	for key := range handlers {
		if err := ch.QueueBind(EventsQueue, key, ExchangePlatformEvents, false, nil); err != nil {
			return fmt.Errorf("queue.consume: bind %s: %w", key, err)
		}
	}
	if err := ch.Qos(8, 0, false); err != nil {
		return fmt.Errorf("queue.consume: qos: %w", err)
	}
	msgs, err := ch.Consume(EventsQueue, "", false, false, false, false, nil)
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
					log.Printf("consumer %s: dropping %s: %v", EventsQueue, m.RoutingKey, err)
				}
				_ = m.Ack(false)
			case Requeue:
				log.Printf("consumer %s: %s failed, requeue: %v", EventsQueue, m.RoutingKey, err)
				_ = m.Nack(false, true)
			case Drop:
				log.Printf("consumer %s: %s failed again, dropped: %v", EventsQueue, m.RoutingKey, err)
				_ = m.Ack(false)
			}
		}
	}
}
