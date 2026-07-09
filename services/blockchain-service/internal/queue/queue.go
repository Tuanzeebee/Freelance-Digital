// Package queue consumes detection.completed and publishes registry.confirmed
// on the asset.events topic exchange (same contract as asset-service/ai-service).
package queue

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"sync"

	amqp "github.com/rabbitmq/amqp091-go"

	"github.com/Tuanzeebee/Freelance-Digital/services/blockchain-service/internal/registrar"
)

const (
	ExchangeAssetEvents    = "asset.events"
	TopicDetectionComplete = "detection.completed"
	TopicRegistryConfirmed = "registry.confirmed"
	queueName              = "blockchain-service.registrar"
)

// Broker owns the AMQP connection for both consuming and publishing.
type Broker struct {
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
	b := &Broker{conn: conn}
	if _, err := b.channel(); err != nil {
		conn.Close()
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
	ch, err := b.conn.Channel()
	if err != nil {
		return nil, fmt.Errorf("queue.Broker: open channel: %w", err)
	}
	if err := ch.ExchangeDeclare(ExchangeAssetEvents, "topic", true, false, false, false, nil); err != nil {
		ch.Close()
		return nil, fmt.Errorf("queue.Broker: declare exchange: %w", err)
	}
	b.ch = ch
	return ch, nil
}

func (b *Broker) publish(ctx context.Context, topic string, payload []byte) error {
	ch, err := b.channel()
	if err != nil {
		return err
	}
	err = ch.PublishWithContext(ctx, ExchangeAssetEvents, topic, false, false, amqp.Publishing{
		ContentType:  "application/json",
		DeliveryMode: amqp.Persistent,
		Body:         payload,
	})
	if err != nil {
		return fmt.Errorf("queue.Broker.publish: %w", err)
	}
	return nil
}

// ConsumeDetections binds the registrar queue and processes verdicts until ctx
// is cancelled. Every registrable verdict yields a registry.confirmed message
// (carrying Error when the chain rejected it) so asset-service always learns
// the outcome.
func (b *Broker) ConsumeDetections(ctx context.Context, reg *registrar.Registrar) error {
	ch, err := b.channel()
	if err != nil {
		return err
	}
	if err := ch.Qos(1, 0, false); err != nil {
		return fmt.Errorf("queue.ConsumeDetections: qos: %w", err)
	}
	q, err := ch.QueueDeclare(queueName, true, false, false, false, nil)
	if err != nil {
		return fmt.Errorf("queue.ConsumeDetections: declare queue: %w", err)
	}
	if err := ch.QueueBind(q.Name, TopicDetectionComplete, ExchangeAssetEvents, false, nil); err != nil {
		return fmt.Errorf("queue.ConsumeDetections: bind: %w", err)
	}
	msgs, err := ch.Consume(q.Name, "", false, false, false, false, nil)
	if err != nil {
		return fmt.Errorf("queue.ConsumeDetections: consume: %w", err)
	}
	log.Printf("registrar consumer bound to %s/%s", ExchangeAssetEvents, TopicDetectionComplete)

	for {
		select {
		case <-ctx.Done():
			return nil
		case msg, ok := <-msgs:
			if !ok {
				return fmt.Errorf("queue.ConsumeDetections: channel closed")
			}
			b.handle(ctx, reg, msg)
		}
	}
}

func (b *Broker) handle(ctx context.Context, reg *registrar.Registrar, msg amqp.Delivery) {
	// Ack in every branch: a poisoned or failed message must not loop forever;
	// failures are reported downstream via registry.confirmed{error}.
	defer msg.Ack(false)

	var res registrar.DetectionResult
	if err := json.Unmarshal(msg.Body, &res); err != nil {
		log.Printf("dropping malformed detection.completed: %v", err)
		return
	}
	conf, registrable, err := reg.Handle(ctx, res)
	if err != nil {
		log.Printf("register asset %s: %v", res.AssetID, err)
	}
	if !registrable || conf == nil {
		return
	}
	payload, err := json.Marshal(conf)
	if err != nil {
		log.Printf("marshal confirmation for %s: %v", res.AssetID, err)
		return
	}
	if err := b.publish(ctx, TopicRegistryConfirmed, payload); err != nil {
		log.Printf("publish registry.confirmed for %s: %v", res.AssetID, err)
		return
	}
	log.Printf("asset %s → %s (tx=%s block=%d err=%q)",
		res.AssetID, TopicRegistryConfirmed, conf.TxHash, conf.BlockNumber, conf.Error)
}

// Close shuts down the channel and connection.
func (b *Broker) Close() error {
	b.mu.Lock()
	if b.ch != nil {
		b.ch.Close()
	}
	b.mu.Unlock()
	return b.conn.Close()
}
