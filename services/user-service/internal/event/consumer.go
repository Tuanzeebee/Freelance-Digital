package event

import (
	"context"
	"log"
	"time"

	amqp "github.com/rabbitmq/amqp091-go"
)

// Handler processes one event body. Returning nil acks the message; an error
// nacks it for ONE redelivery, after which it is dropped with a log line
// (poison-message guard) — handlers must therefore be idempotent (02 spec §5).
type Handler func(ctx context.Context, body []byte) error

// Consumer subscribes a durable queue to the platform topic exchange and
// dispatches messages by routing key.
type Consumer struct {
	url      string
	queue    string
	handlers map[string]Handler
}

// NewConsumer builds a Consumer for the given queue name (one queue per
// service: broadcast events fan out per-service, workers within a service
// share the queue).
func NewConsumer(url, queue string) *Consumer {
	return &Consumer{url: url, queue: queue, handlers: map[string]Handler{}}
}

// Handle registers a handler for a routing key. Call before Run.
func (c *Consumer) Handle(routingKey string, h Handler) {
	c.handlers[routingKey] = h
}

// Run blocks until ctx is cancelled, reconnecting with backoff whenever the
// broker connection drops. Call in a goroutine.
func (c *Consumer) Run(ctx context.Context) {
	for {
		if err := c.consumeOnce(ctx); err != nil {
			log.Printf("consumer: %v — reconnecting in 3s", err)
		}
		select {
		case <-ctx.Done():
			return
		case <-time.After(3 * time.Second):
		}
	}
}

func (c *Consumer) consumeOnce(ctx context.Context) error {
	conn, err := amqp.Dial(c.url)
	if err != nil {
		return err
	}
	defer conn.Close()
	ch, err := conn.Channel()
	if err != nil {
		return err
	}
	defer ch.Close()

	if err := ch.ExchangeDeclare(Exchange, "topic", true, false, false, false, nil); err != nil {
		return err
	}
	q, err := ch.QueueDeclare(c.queue, true, false, false, false, nil)
	if err != nil {
		return err
	}
	for key := range c.handlers {
		if err := ch.QueueBind(q.Name, key, Exchange, false, nil); err != nil {
			return err
		}
	}
	if err := ch.Qos(16, 0, false); err != nil {
		return err
	}
	msgs, err := ch.Consume(q.Name, "", false, false, false, false, nil)
	if err != nil {
		return err
	}
	log.Printf("consumer: listening on %s (%d routing keys)", q.Name, len(c.handlers))

	for {
		select {
		case <-ctx.Done():
			return nil
		case msg, ok := <-msgs:
			if !ok {
				return nil // channel closed → reconnect
			}
			c.dispatch(ctx, msg)
		}
	}
}

func (c *Consumer) dispatch(ctx context.Context, msg amqp.Delivery) {
	h, ok := c.handlers[msg.RoutingKey]
	if !ok {
		_ = msg.Ack(false) // stale binding
		return
	}
	if err := h(ctx, msg.Body); err != nil {
		if msg.Redelivered {
			// Second failure: drop instead of crash-looping the queue. The
			// payload is logged (routing key only — bodies may carry PII).
			log.Printf("consumer: DROP %s after redelivery: %v", msg.RoutingKey, err)
			_ = msg.Ack(false)
			return
		}
		log.Printf("consumer: %s failed, requeueing once: %v", msg.RoutingKey, err)
		_ = msg.Nack(false, true)
		return
	}
	_ = msg.Ack(false)
}
