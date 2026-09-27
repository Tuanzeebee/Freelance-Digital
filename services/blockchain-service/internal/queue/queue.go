// Package queue connects the registrar to the asset.events topic exchange:
// registry.attestation_requested / registry.tx_submitted in,
// registry.attestation_issued / registry.confirmed out.
package queue

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"sync"
	"time"

	amqp "github.com/rabbitmq/amqp091-go"

	"github.com/Tuanzeebee/Freelance-Digital/services/blockchain-service/internal/registrar"
)

const (
	ExchangeAssetEvents          = "asset.events"
	TopicAttestationRequested    = "registry.attestation_requested"
	TopicAttestationIssued       = "registry.attestation_issued"
	TopicTxSubmitted             = "registry.tx_submitted"
	TopicRegistryConfirmed       = "registry.confirmed"
	topicDetectionCompleteLegacy = "detection.completed"
	queueName                    = "blockchain-service.registrar"
	// prefetch bounds concurrent tx verifications (each may wait for mining).
	prefetch = 16
)

// Broker owns the AMQP connection for both consuming and publishing.
type Broker struct {
	url  string
	conn *amqp.Connection

	mu sync.Mutex
	ch *amqp.Channel
}

// NewBroker dials RabbitMQ and declares the asset.events exchange.
func NewBroker(url string) (*Broker, error) {
	conn, err := amqp.Dial(url)
	if err != nil {
		return nil, fmt.Errorf("queue.NewBroker: dial: %w", err)
	}
	b := &Broker{url: url, conn: conn}
	if _, err := b.channel(); err != nil {
		_ = conn.Close()
		return nil, err
	}
	return b, nil
}

func (b *Broker) channel() (*amqp.Channel, error) {
	b.mu.Lock()
	defer b.mu.Unlock()
	if b.ch != nil && !b.ch.IsClosed() {
		return b.ch, nil
	}
	// A broker restart kills the connection, not just the channel: redial.
	if b.conn.IsClosed() {
		conn, err := amqp.Dial(b.url)
		if err != nil {
			return nil, fmt.Errorf("queue.Broker: redial: %w", err)
		}
		b.conn = conn
	}
	ch, err := b.conn.Channel()
	if err != nil {
		return nil, fmt.Errorf("queue.Broker: open channel: %w", err)
	}
	if err := ch.ExchangeDeclare(ExchangeAssetEvents, "topic", true, false, false, false, nil); err != nil {
		_ = ch.Close()
		return nil, fmt.Errorf("queue.Broker: declare exchange: %w", err)
	}
	b.ch = ch
	return ch, nil
}

func (b *Broker) publish(ctx context.Context, topic, messageID string, v any) error {
	payload, err := json.Marshal(v)
	if err != nil {
		return fmt.Errorf("queue.Broker.publish: %w", err)
	}
	ch, err := b.channel()
	if err != nil {
		return err
	}
	err = ch.PublishWithContext(ctx, ExchangeAssetEvents, topic, false, false, amqp.Publishing{
		ContentType:  "application/json",
		DeliveryMode: amqp.Persistent,
		MessageId:    messageID,
		Body:         payload,
	})
	if err != nil {
		return fmt.Errorf("queue.Broker.publish: %w", err)
	}
	return nil
}

// ConsumeForever keeps the registrar consumer alive across broker restarts
// (redial + rebind with capped backoff) until ctx is cancelled.
func (b *Broker) ConsumeForever(ctx context.Context, reg *registrar.Registrar) {
	backoff := time.Second
	for {
		started := time.Now()
		err := b.Consume(ctx, reg)
		if ctx.Err() != nil {
			return
		}
		if time.Since(started) > time.Minute {
			backoff = time.Second // it was healthy for a while: retry fast
		}
		log.Printf("registrar consumer stopped, reconnecting in %s: %v", backoff, err)
		select {
		case <-ctx.Done():
			return
		case <-time.After(backoff):
		}
		backoff = min(backoff*2, 30*time.Second)
	}
}

// Consume binds the registrar queue and serves requests until ctx is
// cancelled. Messages are handled concurrently (up to prefetch) because a
// verification can wait minutes for the tx to be mined.
func (b *Broker) Consume(ctx context.Context, reg *registrar.Registrar) error {
	ch, err := b.channel()
	if err != nil {
		return err
	}
	if err := ch.Qos(prefetch, 0, false); err != nil {
		return fmt.Errorf("queue.Consume: qos: %w", err)
	}
	q, err := ch.QueueDeclare(queueName, true, false, false, false, nil)
	if err != nil {
		return fmt.Errorf("queue.Consume: declare queue: %w", err)
	}
	// The custodial flow registered straight from detection.completed; the
	// durable queue may still carry that binding.
	if err := ch.QueueUnbind(q.Name, topicDetectionCompleteLegacy, ExchangeAssetEvents, nil); err != nil {
		return fmt.Errorf("queue.Consume: unbind legacy: %w", err)
	}
	for _, key := range []string{TopicAttestationRequested, TopicTxSubmitted} {
		if err := ch.QueueBind(q.Name, key, ExchangeAssetEvents, false, nil); err != nil {
			return fmt.Errorf("queue.Consume: bind %s: %w", key, err)
		}
	}
	msgs, err := ch.Consume(q.Name, "", false, false, false, false, nil)
	if err != nil {
		return fmt.Errorf("queue.Consume: consume: %w", err)
	}
	log.Printf("registrar consumer bound to %s/{%s,%s}", ExchangeAssetEvents, TopicAttestationRequested, TopicTxSubmitted)

	// Graceful shutdown waits for in-flight handlers; a dead channel does not
	// (their acks are lost anyway and the broker redelivers — handlers are
	// idempotent downstream), so reconnecting is never blocked by a slow verify.
	var wg sync.WaitGroup
	for {
		select {
		case <-ctx.Done():
			wg.Wait()
			return nil
		case msg, ok := <-msgs:
			if !ok {
				return fmt.Errorf("queue.Consume: channel closed")
			}
			wg.Add(1)
			go func() {
				defer wg.Done()
				b.settle(msg, b.handle(ctx, reg, msg))
			}()
		}
	}
}

// settle acks processed or permanently bad messages and requeues the rest.
func (b *Broker) settle(msg amqp.Delivery, err error) {
	switch {
	case err == nil:
		_ = msg.Ack(false)
	case errors.Is(err, registrar.ErrInvalidRequest):
		log.Printf("dropping %s: %v", msg.RoutingKey, err)
		_ = msg.Ack(false)
	default:
		log.Printf("%s failed, requeue: %v", msg.RoutingKey, err)
		_ = msg.Nack(false, true)
	}
}

func (b *Broker) handle(ctx context.Context, reg *registrar.Registrar, msg amqp.Delivery) error {
	switch msg.RoutingKey {
	case TopicAttestationRequested:
		var req registrar.AttestationRequested
		if err := json.Unmarshal(msg.Body, &req); err != nil {
			return fmt.Errorf("%w: %v", registrar.ErrInvalidRequest, err)
		}
		issued, err := reg.Issue(req)
		if err != nil {
			return err
		}
		log.Printf("attestation issued for asset %s (owner %s, deadline %d)", issued.AssetID, issued.Owner, issued.Deadline)
		return b.publish(ctx, TopicAttestationIssued, issued.EventID, issued)
	case TopicTxSubmitted:
		var req registrar.TxSubmitted
		if err := json.Unmarshal(msg.Body, &req); err != nil {
			return fmt.Errorf("%w: %v", registrar.ErrInvalidRequest, err)
		}
		conf, err := reg.Verify(ctx, req)
		if err != nil {
			return err
		}
		log.Printf("asset %s tx %s → %s (block %d, err=%q)", conf.AssetID, conf.TxHash, TopicRegistryConfirmed, conf.BlockNumber, conf.Error)
		// Background ctx: a verified outcome must be published even while
		// shutting down.
		return b.publish(context.Background(), TopicRegistryConfirmed, conf.EventID, conf)
	default:
		return fmt.Errorf("%w: unexpected routing key %s", registrar.ErrInvalidRequest, msg.RoutingKey)
	}
}

// Close shuts down the channel and connection.
func (b *Broker) Close() error {
	b.mu.Lock()
	defer b.mu.Unlock()
	if b.ch != nil {
		_ = b.ch.Close()
	}
	return b.conn.Close()
}
