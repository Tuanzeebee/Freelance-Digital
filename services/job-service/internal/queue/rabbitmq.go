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

// dialTimeout bounds one connection attempt, and confirmTimeout one wait for the broker's ack;
// the relay calls Publish while it holds row locks, and a broker under a resource alarm stops
// acknowledging without closing the connection.
const (
	dialTimeout    = 5 * time.Second
	confirmTimeout = 10 * time.Second
)

// RabbitPublisher publishes persistent JSON messages to ExchangePlatformEvents. It connects on the
// first Publish and reconnects after the connection dies, so job-service starts and serves HTTP
// while the broker is down; the outbox keeps the events meanwhile.
//
// Publish returns nil only when the broker took the message: the channel is in confirm mode, and a
// job event is mandatory, so an exchange with no matching queue is an error, not a silent drop
// (anchor requests are best effort, see Mandatory).
type RabbitPublisher struct {
	url string

	// publishMu lets one Publish at a time use the channel, so a basic.return is matched to the
	// message that caused it.
	publishMu sync.Mutex

	mu      sync.Mutex
	conn    *amqp.Connection
	ch      *amqp.Channel
	returns chan amqp.Return // basic.return of ch
	closed  bool
}

// NewRabbitPublisher returns a publisher for url. It does not dial.
func NewRabbitPublisher(url string) *RabbitPublisher {
	return &RabbitPublisher{url: url}
}

// channel returns the current channel and its basic.return feed, dialing, reopening the channel
// (in confirm mode) and redeclaring the exchange when the previous one died. Errors must not echo
// the URL: it holds the broker password.
func (p *RabbitPublisher) channel() (*amqp.Channel, <-chan amqp.Return, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.closed {
		return nil, nil, errors.New("queue.RabbitPublisher: closed")
	}
	if p.ch != nil && !p.ch.IsClosed() {
		return p.ch, p.returns, nil
	}
	if p.conn == nil || p.conn.IsClosed() {
		conn, err := amqp.DialConfig(p.url, amqp.Config{Dial: amqp.DefaultDial(dialTimeout)})
		if err != nil {
			var bad *url.Error
			if errors.As(err, &bad) {
				err = bad.Err // a *url.Error quotes the whole URL, password included
			}
			return nil, nil, fmt.Errorf("queue.RabbitPublisher: dial: %w", err)
		}
		p.conn = conn
	}
	ch, err := p.conn.Channel()
	if err != nil {
		return nil, nil, fmt.Errorf("queue.RabbitPublisher: open channel: %w", err)
	}
	if err := ch.Confirm(false); err != nil {
		_ = ch.Close()
		return nil, nil, fmt.Errorf("queue.RabbitPublisher: confirm mode: %w", err)
	}
	if err := ch.ExchangeDeclare(ExchangePlatformEvents, "topic", true, false, false, false, nil); err != nil {
		_ = ch.Close()
		return nil, nil, fmt.Errorf("queue.RabbitPublisher: declare exchange: %w", err)
	}
	p.ch, p.returns = ch, ch.NotifyReturn(make(chan amqp.Return, 8))
	return ch, p.returns, nil
}

// Publish sends body with messageID as the AMQP MessageId, which consumers dedupe on, and waits
// for the broker's ack. It fails when the broker nacks, no queue is bound for routingKey, the
// channel dies while waiting (the next call reopens it), or ctx ends. A failed publish may still
// have reached a queue (a lost ack), so consumers must dedupe on MessageId.
func (p *RabbitPublisher) Publish(ctx context.Context, exchange, routingKey string, body []byte, messageID string) error {
	p.publishMu.Lock()
	defer p.publishMu.Unlock()
	ch, returns, err := p.channel()
	if err != nil {
		return err
	}
	for len(returns) > 0 { // returns of an earlier, abandoned publish
		<-returns
	}
	ctx, cancel := context.WithTimeout(ctx, confirmTimeout)
	defer cancel()
	dc, err := ch.PublishWithDeferredConfirmWithContext(ctx, exchange, routingKey, Mandatory(routingKey), false, amqp.Publishing{
		ContentType:  "application/json",
		DeliveryMode: amqp.Persistent,
		MessageId:    messageID,
		Body:         body,
	})
	if err != nil {
		return fmt.Errorf("queue.RabbitPublisher.Publish %s/%s: %w", exchange, routingKey, err)
	}
	if dc == nil { // only when the channel is not in confirm mode, which channel() rules out
		return fmt.Errorf("queue.RabbitPublisher.Publish %s/%s: channel is not in confirm mode", exchange, routingKey)
	}
	acked, err := dc.WaitContext(ctx)
	if err != nil {
		return fmt.Errorf("queue.RabbitPublisher.Publish %s/%s: waiting for the broker's ack: %w", exchange, routingKey, err)
	}
	if !acked {
		return fmt.Errorf("queue.RabbitPublisher.Publish %s/%s: broker nacked the message or the channel closed", exchange, routingKey)
	}
	// For an unroutable mandatory message the broker sends basic.return before basic.ack, and the
	// client handles both in order, so the return is already queued when the ack is seen.
	for len(returns) > 0 {
		if r := <-returns; r.MessageId == messageID {
			return fmt.Errorf("queue.RabbitPublisher.Publish %s/%s: returned by the broker, no queue bound (%d %s)",
				exchange, routingKey, r.ReplyCode, r.ReplyText)
		}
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
