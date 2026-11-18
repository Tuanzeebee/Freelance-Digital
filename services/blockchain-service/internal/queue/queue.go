// Package queue connects blockchain-service to RabbitMQ:
//   - registrar on asset.events: registry.attestation_requested /
//     registry.tx_submitted in, registry.attestation_issued / registry.confirmed out;
//   - payment verifier on fdasmart.events: payment.chain_submitted in,
//     payment.chain_confirmed / payment.chain_rejected out (ADR-004 P13);
//   - anchorer on fdasmart.events: anchor.requested in, anchor.confirmed /
//     anchor.failed out (ADR-004 Phase 6).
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

	"github.com/Tuanzeebee/Freelance-Digital/services/blockchain-service/internal/anchor"
	"github.com/Tuanzeebee/Freelance-Digital/services/blockchain-service/internal/payment"
	"github.com/Tuanzeebee/Freelance-Digital/services/blockchain-service/internal/registrar"
	"github.com/Tuanzeebee/Freelance-Digital/services/blockchain-service/internal/relay"
)

const (
	ExchangeAssetEvents          = "asset.events"
	ExchangePlatformEvents       = "fdasmart.events"
	TopicAttestationRequested    = "registry.attestation_requested"
	TopicAttestationIssued       = "registry.attestation_issued"
	TopicTxSubmitted             = "registry.tx_submitted"
	TopicRegistryConfirmed       = "registry.confirmed"
	topicDetectionCompleteLegacy = "detection.completed"
	registrarQueue               = "blockchain-service.registrar"
	paymentsQueue                = "blockchain-service.payments"
	anchorsQueue                 = "blockchain-service.anchors"
	sandboxQueue                 = "blockchain-service.sandbox"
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

// NewBroker dials RabbitMQ and declares both exchanges.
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
	for _, ex := range []string{ExchangeAssetEvents, ExchangePlatformEvents} {
		if err := ch.ExchangeDeclare(ex, "topic", true, false, false, false, nil); err != nil {
			_ = ch.Close()
			return nil, fmt.Errorf("queue.Broker: declare exchange %s: %w", ex, err)
		}
	}
	b.ch = ch
	return ch, nil
}

// consumerChannel opens a channel owned by a single consumer (registrar and
// payments run concurrently): sharing one channel races on the broker (503
// "unexpected command") and can strand an unacked delivery.
func (b *Broker) consumerChannel() (*amqp.Channel, error) {
	if _, err := b.channel(); err != nil { // redials and declares the exchanges
		return nil, err
	}
	b.mu.Lock()
	defer b.mu.Unlock()
	ch, err := b.conn.Channel()
	if err != nil {
		return nil, fmt.Errorf("queue.Broker: open consumer channel: %w", err)
	}
	return ch, nil
}

func (b *Broker) publish(ctx context.Context, exchange, topic, messageID string, v any) error {
	payload, err := json.Marshal(v)
	if err != nil {
		return fmt.Errorf("queue.Broker.publish: %w", err)
	}
	ch, err := b.channel()
	if err != nil {
		return err
	}
	err = ch.PublishWithContext(ctx, exchange, topic, false, false, amqp.Publishing{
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

// route is one consumer: a durable queue bound to keys on one exchange.
type route struct {
	name     string
	exchange string
	queue    string
	keys     []string
	unbind   []string // stale bindings to drop from a pre-existing durable queue
	handle   func(ctx context.Context, msg amqp.Delivery) error
}

// ConsumeForever keeps the registrar consumer alive across broker restarts.
func (b *Broker) ConsumeForever(ctx context.Context, reg *registrar.Registrar) {
	b.consumeForever(ctx, route{
		name: "registrar", exchange: ExchangeAssetEvents, queue: registrarQueue,
		keys: []string{TopicAttestationRequested, TopicTxSubmitted},
		// The custodial flow registered straight from detection.completed; the
		// durable queue may still carry that binding.
		unbind: []string{topicDetectionCompleteLegacy},
		handle: func(ctx context.Context, msg amqp.Delivery) error { return b.handleRegistrar(ctx, reg, msg) },
	})
}

// ConsumePaymentsForever keeps the wallet-rail payment verifier alive.
func (b *Broker) ConsumePaymentsForever(ctx context.Context, v *payment.Verifier) {
	b.consumeForever(ctx, route{
		name: "payments", exchange: ExchangePlatformEvents, queue: paymentsQueue,
		keys:   []string{payment.TopicChainSubmitted},
		handle: func(ctx context.Context, msg amqp.Delivery) error { return b.handlePayment(ctx, v, msg) },
	})
}

// ConsumeAnchorsForever keeps the evidence anchorer alive.
func (b *Broker) ConsumeAnchorsForever(ctx context.Context, a *anchor.Anchorer) {
	b.consumeForever(ctx, route{
		name: "anchors", exchange: ExchangePlatformEvents, queue: anchorsQueue,
		keys:   []string{anchor.TopicRequested},
		handle: func(ctx context.Context, msg amqp.Delivery) error { return b.handleAnchor(ctx, a, msg) },
	})
}

// ConsumeSandboxForever serves the testnet wallet sandbox (ADR-054).
func (b *Broker) ConsumeSandboxForever(ctx context.Context, r *relay.Relay) {
	b.consumeForever(ctx, route{
		name: "sandbox", exchange: ExchangePlatformEvents, queue: sandboxQueue,
		keys:   []string{relay.TopicQuoteRequested, relay.TopicLookup, relay.TopicCommand},
		handle: func(ctx context.Context, msg amqp.Delivery) error { return b.handleSandbox(ctx, r, msg) },
	})
}

// consumeForever redials + rebinds with capped backoff until ctx is cancelled.
func (b *Broker) consumeForever(ctx context.Context, r route) {
	backoff := time.Second
	for {
		started := time.Now()
		err := b.consume(ctx, r)
		if ctx.Err() != nil {
			return
		}
		if time.Since(started) > time.Minute {
			backoff = time.Second // it was healthy for a while: retry fast
		}
		log.Printf("%s consumer stopped, reconnecting in %s: %v", r.name, backoff, err)
		select {
		case <-ctx.Done():
			return
		case <-time.After(backoff):
		}
		backoff = min(backoff*2, 30*time.Second)
	}
}

// consume binds the route's queue and serves messages until ctx is
// cancelled. Messages are handled concurrently (up to prefetch) because a
// verification can wait minutes for the tx to be mined.
func (b *Broker) consume(ctx context.Context, r route) error {
	ch, err := b.consumerChannel()
	if err != nil {
		return err
	}
	defer ch.Close()
	if err := ch.Qos(prefetch, 0, false); err != nil {
		return fmt.Errorf("queue.consume: qos: %w", err)
	}
	q, err := ch.QueueDeclare(r.queue, true, false, false, false, nil)
	if err != nil {
		return fmt.Errorf("queue.consume: declare queue: %w", err)
	}
	for _, key := range r.unbind {
		if err := ch.QueueUnbind(q.Name, key, r.exchange, nil); err != nil {
			return fmt.Errorf("queue.consume: unbind %s: %w", key, err)
		}
	}
	for _, key := range r.keys {
		if err := ch.QueueBind(q.Name, key, r.exchange, false, nil); err != nil {
			return fmt.Errorf("queue.consume: bind %s: %w", key, err)
		}
	}
	msgs, err := ch.Consume(q.Name, "", false, false, false, false, nil)
	if err != nil {
		return fmt.Errorf("queue.consume: consume: %w", err)
	}
	log.Printf("%s consumer bound to %s/%v", r.name, r.exchange, r.keys)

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
				return fmt.Errorf("queue.consume: channel closed")
			}
			wg.Add(1)
			go func() {
				defer wg.Done()
				b.settle(msg, r.handle(ctx, msg))
			}()
		}
	}
}

// settle acks processed or permanently bad messages and requeues the rest.
// Handlers only return a retryable error on shutdown or broker failure:
// every verification ends in a published outcome.
func (b *Broker) settle(msg amqp.Delivery, err error) {
	switch {
	case err == nil:
		_ = msg.Ack(false)
	case errors.Is(err, registrar.ErrInvalidRequest), errors.Is(err, payment.ErrInvalidRequest),
		errors.Is(err, anchor.ErrInvalidRequest), errors.Is(err, relay.ErrInvalidRequest):
		log.Printf("dropping %s: %v", msg.RoutingKey, err)
		_ = msg.Ack(false)
	default:
		log.Printf("%s failed, requeue: %v", msg.RoutingKey, err)
		_ = msg.Nack(false, true)
	}
}

func (b *Broker) handleRegistrar(ctx context.Context, reg *registrar.Registrar, msg amqp.Delivery) error {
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
		return b.publish(ctx, ExchangeAssetEvents, TopicAttestationIssued, issued.EventID, issued)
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
		return b.publish(context.Background(), ExchangeAssetEvents, TopicRegistryConfirmed, conf.EventID, conf)
	default:
		return fmt.Errorf("%w: unexpected routing key %s", registrar.ErrInvalidRequest, msg.RoutingKey)
	}
}

func (b *Broker) handlePayment(ctx context.Context, v *payment.Verifier, msg amqp.Delivery) error {
	var s payment.Submitted
	if err := json.Unmarshal(msg.Body, &s); err != nil {
		return fmt.Errorf("%w: %v", payment.ErrInvalidRequest, err)
	}
	out, confirmed, err := v.Verify(ctx, s)
	if err != nil {
		return err
	}
	topic := payment.TopicChainRejected
	if confirmed {
		topic = payment.TopicChainConfirmed
	}
	log.Printf("order %s tx %s → %s (block %d, reason=%q)", out.OrderID, out.TxHash, topic, out.BlockNumber, out.Reason)
	// One outcome per submission: dedupe key is the submission's event id.
	return b.publish(context.Background(), ExchangePlatformEvents, topic, "outcome:"+s.EventID, out)
}

func (b *Broker) handleAnchor(ctx context.Context, a *anchor.Anchorer, msg amqp.Delivery) error {
	var req anchor.Requested
	if err := json.Unmarshal(msg.Body, &req); err != nil {
		return fmt.Errorf("%w: %v", anchor.ErrInvalidRequest, err)
	}
	res, err := a.Anchor(ctx, req)
	if err != nil {
		return err
	}
	topic := anchor.TopicConfirmed
	if res.Reason != "" {
		topic = anchor.TopicFailed
	}
	log.Printf("anchor batch %s root %s → %s (tx %s, reason=%q)", res.BatchID, res.MerkleRoot, topic, res.TxHash, res.Reason)
	// A redelivered request after a sent tx anchors the same root twice:
	// harmless (escrow keeps the first confirmation), costs only gas.
	return b.publish(context.Background(), ExchangePlatformEvents, topic, "anchor:"+req.EventID, res)
}

func (b *Broker) handleSandbox(ctx context.Context, r *relay.Relay, msg amqp.Delivery) error {
	publish := func(topic, id string, v any) error {
		return b.publish(context.Background(), ExchangePlatformEvents, topic, id, v)
	}
	switch msg.RoutingKey {
	case relay.TopicQuoteRequested:
		var req relay.QuoteRequested
		if err := json.Unmarshal(msg.Body, &req); err != nil {
			return fmt.Errorf("%w: %v", relay.ErrInvalidRequest, err)
		}
		signed, err := r.SignQuote(req)
		if err != nil {
			return err
		}
		return publish(relay.TopicQuoteSigned, "quote:"+req.EventID, signed)
	case relay.TopicLookup:
		var req relay.Lookup
		if err := json.Unmarshal(msg.Body, &req); err != nil {
			return fmt.Errorf("%w: %v", relay.ErrInvalidRequest, err)
		}
		funded, err := r.LookupDeal(ctx, req)
		if err != nil {
			if errors.Is(err, relay.ErrInvalidRequest) || ctx.Err() != nil {
				return err
			}
			log.Printf("escrow lookup for order %s failed: %v", req.OrderID, err)
			return nil // the worker asks again in a few seconds
		}
		if funded == nil {
			return nil
		}
		return publish(relay.TopicFunded, "funded:"+req.EventID, funded)
	case relay.TopicCommand:
		var req relay.Command
		if err := json.Unmarshal(msg.Body, &req); err != nil {
			return fmt.Errorf("%w: %v", relay.ErrInvalidRequest, err)
		}
		res, err := r.Execute(ctx, req)
		if err != nil {
			return err
		}
		log.Printf("chain command %s %s → %s (tx %s, reason=%q)", req.Kind, req.CommandID, res.Status, res.TxHash, res.Reason)
		return publish(relay.TopicCommandResult, "result:"+req.EventID, res)
	}
	return fmt.Errorf("%w: unexpected routing key %s", relay.ErrInvalidRequest, msg.RoutingKey)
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
