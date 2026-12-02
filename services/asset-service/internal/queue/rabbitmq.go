package queue

import (
	"context"
	"fmt"
	"sync"

	amqp "github.com/rabbitmq/amqp091-go"
)

// Exchanges (ADR-003 Q7). asset.events carries the technical pipeline
// (asset.uploaded, detection.completed, registry.*); fdasmart.events carries
// business events other services consume (asset.listed, payment.completed).
const (
	ExchangeAssetEvents    = "asset.events"
	ExchangePlatformEvents = "fdasmart.events"
)

type rabbitPublisher struct {
	url  string
	conn *amqp.Connection

	mu sync.Mutex
	ch *amqp.Channel
}

// NewRabbitPublisher dials RabbitMQ, declares both topic exchanges and
// returns a publisher/consumer. Callers should defer Close().
func NewRabbitPublisher(url string) (*rabbitPublisher, error) {
	conn, err := amqp.Dial(url)
	if err != nil {
		return nil, fmt.Errorf("queue.NewRabbitPublisher: dial: %w", err)
	}
	p := &rabbitPublisher{url: url, conn: conn}
	if _, err := p.channel(); err != nil {
		conn.Close()
		return nil, err
	}
	return p, nil
}

// channel returns the current channel, reopening it — and redialing the
// connection after a broker restart — when the previous one died (amqp
// channels die on failed operations, connections on broker restarts).
func (p *rabbitPublisher) channel() (*amqp.Channel, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.ch != nil && !p.ch.IsClosed() {
		return p.ch, nil
	}
	if p.conn.IsClosed() {
		conn, err := amqp.Dial(p.url)
		if err != nil {
			return nil, fmt.Errorf("queue.rabbitPublisher: redial: %w", err)
		}
		p.conn = conn
	}
	ch, err := p.conn.Channel()
	if err != nil {
		return nil, fmt.Errorf("queue.rabbitPublisher: open channel: %w", err)
	}
	for _, ex := range []string{ExchangeAssetEvents, ExchangePlatformEvents} {
		if err := ch.ExchangeDeclare(ex, "topic", true, false, false, false, nil); err != nil {
			_ = ch.Close()
			return nil, fmt.Errorf("queue.rabbitPublisher: declare exchange %s: %w", ex, err)
		}
	}
	for q, keys := range map[string][]string{JobsQueue: JobRoutingKeys, EvidenceQueue: EvidenceRoutingKeys, PreviewQueue: PreviewRoutingKeys} {
		if _, err := ch.QueueDeclare(q, true, false, false, false, nil); err != nil {
			_ = ch.Close()
			return nil, fmt.Errorf("queue.rabbitPublisher: declare %s: %w", q, err)
		}
		for _, key := range keys {
			if err := ch.QueueBind(q, key, ExchangeAssetEvents, false, nil); err != nil {
				_ = ch.Close()
				return nil, fmt.Errorf("queue.rabbitPublisher: bind %s: %w", key, err)
			}
		}
	}
	p.ch = ch
	return ch, nil
}

// consumerChannel opens a dedicated channel for one consumer on the shared
// connection (redialed and with exchanges declared through channel()).
func (p *rabbitPublisher) consumerChannel() (*amqp.Channel, error) {
	if _, err := p.channel(); err != nil {
		return nil, err
	}
	p.mu.Lock()
	defer p.mu.Unlock()
	ch, err := p.conn.Channel()
	if err != nil {
		return nil, fmt.Errorf("queue.rabbitPublisher: open consumer channel: %w", err)
	}
	return ch, nil
}

func (p *rabbitPublisher) Publish(ctx context.Context, exchange, routingKey string, body []byte, messageID string) error {
	ch, err := p.channel()
	if err != nil {
		return err
	}
	err = ch.PublishWithContext(ctx, exchange, routingKey, false, false, amqp.Publishing{
		ContentType:  "application/json",
		DeliveryMode: amqp.Persistent,
		MessageId:    messageID,
		Body:         body,
	})
	if err != nil {
		return fmt.Errorf("queue.rabbitPublisher.Publish %s/%s: %w", exchange, routingKey, err)
	}
	return nil
}

// Close shuts down the channel and connection.
func (p *rabbitPublisher) Close() error {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.ch != nil {
		p.ch.Close()
	}
	return p.conn.Close()
}
