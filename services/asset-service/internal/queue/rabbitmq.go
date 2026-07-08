package queue

import (
	"context"
	"fmt"
	"sync"

	amqp "github.com/rabbitmq/amqp091-go"
)

// ExchangeAssetEvents is the topic exchange all asset lifecycle events go
// through; consumers bind routing keys like "asset.uploaded".
const ExchangeAssetEvents = "asset.events"

type rabbitPublisher struct {
	conn *amqp.Connection

	mu sync.Mutex
	ch *amqp.Channel
}

// NewRabbitPublisher dials RabbitMQ, declares the asset.events topic exchange,
// and returns a Publisher. Callers should defer Close().
func NewRabbitPublisher(url string) (*rabbitPublisher, error) {
	conn, err := amqp.Dial(url)
	if err != nil {
		return nil, fmt.Errorf("queue.NewRabbitPublisher: dial: %w", err)
	}
	p := &rabbitPublisher{conn: conn}
	if _, err := p.channel(); err != nil {
		conn.Close()
		return nil, err
	}
	return p, nil
}

// channel returns the current channel, reopening it if the previous one was
// closed by a broker error (amqp channels die on failed operations).
func (p *rabbitPublisher) channel() (*amqp.Channel, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.ch != nil && !p.ch.IsClosed() {
		return p.ch, nil
	}
	ch, err := p.conn.Channel()
	if err != nil {
		return nil, fmt.Errorf("queue.rabbitPublisher: open channel: %w", err)
	}
	if err := ch.ExchangeDeclare(ExchangeAssetEvents, "topic", true, false, false, false, nil); err != nil {
		ch.Close()
		return nil, fmt.Errorf("queue.rabbitPublisher: declare exchange: %w", err)
	}
	p.ch = ch
	return ch, nil
}

func (p *rabbitPublisher) Publish(ctx context.Context, topic string, payload []byte) error {
	ch, err := p.channel()
	if err != nil {
		return err
	}
	err = ch.PublishWithContext(ctx, ExchangeAssetEvents, topic, false, false, amqp.Publishing{
		ContentType:  "application/json",
		DeliveryMode: amqp.Persistent,
		Body:         payload,
	})
	if err != nil {
		return fmt.Errorf("queue.rabbitPublisher.Publish: %w", err)
	}
	return nil
}

// Close shuts down the channel and connection.
func (p *rabbitPublisher) Close() error {
	p.mu.Lock()
	if p.ch != nil {
		p.ch.Close()
	}
	p.mu.Unlock()
	return p.conn.Close()
}
