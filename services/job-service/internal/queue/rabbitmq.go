// Package queue publishes job-service's outbox rows to RabbitMQ.
package queue

import (
	"context"
	"errors"
	"fmt"
	"net/url"
	"sync"
	"time"

	amqp "github.com/rabbitmq/amqp091-go"
)

// ExchangePlatformEvents is the topic exchange every service's business events share.
const ExchangePlatformEvents = "fdasmart.events"

// dialTimeout bounds one connection attempt; the relay calls Publish while it holds row locks.
const dialTimeout = 5 * time.Second

// RabbitPublisher publishes persistent JSON messages to ExchangePlatformEvents. It connects on the
// first Publish and reconnects after the connection dies, so job-service starts and serves HTTP
// while the broker is down; the outbox keeps the events meanwhile.
type RabbitPublisher struct {
	url string

	mu     sync.Mutex
	conn   *amqp.Connection
	ch     *amqp.Channel
	closed bool
}

// NewRabbitPublisher returns a publisher for url. It does not dial.
func NewRabbitPublisher(url string) *RabbitPublisher {
	return &RabbitPublisher{url: url}
}

// channel returns the current channel, dialing, reopening it and redeclaring the exchange when
// the previous one died. Errors must not echo the URL: it holds the broker password.
func (p *RabbitPublisher) channel() (*amqp.Channel, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.closed {
		return nil, errors.New("queue.RabbitPublisher: closed")
	}
	if p.ch != nil && !p.ch.IsClosed() {
		return p.ch, nil
	}
	if p.conn == nil || p.conn.IsClosed() {
		conn, err := amqp.DialConfig(p.url, amqp.Config{Dial: amqp.DefaultDial(dialTimeout)})
		if err != nil {
			var bad *url.Error
			if errors.As(err, &bad) {
				err = bad.Err // a *url.Error quotes the whole URL, password included
			}
			return nil, fmt.Errorf("queue.RabbitPublisher: dial: %w", err)
		}
		p.conn = conn
	}
	ch, err := p.conn.Channel()
	if err != nil {
		return nil, fmt.Errorf("queue.RabbitPublisher: open channel: %w", err)
	}
	if err := ch.ExchangeDeclare(ExchangePlatformEvents, "topic", true, false, false, false, nil); err != nil {
		_ = ch.Close()
		return nil, fmt.Errorf("queue.RabbitPublisher: declare exchange: %w", err)
	}
	p.ch = ch
	return ch, nil
}

// Publish sends body with messageID as the AMQP MessageId, which consumers dedupe on.
func (p *RabbitPublisher) Publish(ctx context.Context, exchange, routingKey string, body []byte, messageID string) error {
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
		return fmt.Errorf("queue.RabbitPublisher.Publish %s/%s: %w", exchange, routingKey, err)
	}
	return nil
}

// Close shuts the channel and connection and stops later Publish calls from redialing.
func (p *RabbitPublisher) Close() error {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.closed = true
	if p.ch != nil {
		_ = p.ch.Close()
	}
	if p.conn == nil || p.conn.IsClosed() {
		return nil
	}
	return p.conn.Close()
}
