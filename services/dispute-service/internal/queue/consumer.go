package queue

import (
	"context"
	"errors"
	"fmt"
	"log"
	"time"

	amqp "github.com/rabbitmq/amqp091-go"

	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/metrics"
)

// Queues consumed by dispute-service.
const (
	EscrowQueue   = "dispute-service.escrow"   // escrow.disputed (ADR-006 Q2)
	AnalysisQueue = "dispute-service.analysis" // asset.integrity_checked, ai.dispute_analyzed, ai.violation_checked (ADR-006 Q11)
	// ProjectionQueue keeps the asset → seller and KYC projections (ADR-006 Q1).
	ProjectionQueue = "dispute-service.projections"
	// AnchorQueue receives blockchain-service's anchor results (escrow's too:
	// batch ids that are not ours are ignored).
	AnchorQueue = "dispute-service.anchors"
	// DevQueue receives escrow's dev.clock_advanced (bound only in development/test).
	DevQueue = "dispute-service.dev"
	// deadLetterQueue parks messages that still fail after one redelivery.
	deadLetterQueue = "dispute-service.dlq"
)

// Handler processes one event payload for a routing key.
type Handler func(ctx context.Context, payload []byte) error

// Binding routes one (exchange, routing key) pair to a handler.
type Binding struct {
	Exchange   string
	RoutingKey string
	Handle     Handler
}

// Disposition is what the consumer does with a message after its handler ran.
type Disposition int

const (
	Ack        Disposition = iota // processed, or permanently unprocessable
	Requeue                       // transient failure, first delivery
	DeadLetter                    // transient failure after a redelivery
)

// Decide maps a handler outcome onto a disposition.
func Decide(err error, redelivered bool) Disposition {
	switch {
	case err == nil, errors.Is(err, ErrPermanent):
		return Ack
	case !redelivered:
		return Requeue
	default:
		return DeadLetter
	}
}

// ConsumeForever keeps a consumer alive across broker restarts.
func (p *rabbitPublisher) ConsumeForever(ctx context.Context, queue string, bindings []Binding) {
	for {
		err := p.Consume(ctx, queue, bindings)
		if ctx.Err() != nil {
			return
		}
		log.Printf("consumer %s stopped, reconnecting: %v", queue, err)
		select {
		case <-ctx.Done():
			return
		case <-time.After(3 * time.Second):
		}
	}
}

// Consume binds queue to every binding and dispatches messages until ctx is
// cancelled.
func (p *rabbitPublisher) Consume(ctx context.Context, queue string, bindings []Binding) error {
	ch, err := p.consumerChannel()
	if err != nil {
		return err
	}
	defer ch.Close()
	if err := ch.Qos(1, 0, false); err != nil {
		return fmt.Errorf("queue.Consume: qos: %w", err)
	}
	if _, err := ch.QueueDeclare(deadLetterQueue, true, false, false, false, nil); err != nil {
		return fmt.Errorf("queue.Consume: declare dlq: %w", err)
	}
	q, err := ch.QueueDeclare(queue, true, false, false, false, nil)
	if err != nil {
		return fmt.Errorf("queue.Consume: declare queue: %w", err)
	}
	handlers := map[string]Handler{}
	for _, b := range bindings {
		if err := ch.QueueBind(q.Name, b.RoutingKey, b.Exchange, false, nil); err != nil {
			return fmt.Errorf("queue.Consume: bind %s/%s: %w", b.Exchange, b.RoutingKey, err)
		}
		handlers[b.Exchange+"|"+b.RoutingKey] = b.Handle
	}
	msgs, err := ch.Consume(q.Name, "", false, false, false, false, nil)
	if err != nil {
		return fmt.Errorf("queue.Consume: consume: %w", err)
	}
	log.Printf("consumer %s: %d bindings", queue, len(bindings))

	for {
		select {
		case <-ctx.Done():
			return nil
		case msg, ok := <-msgs:
			if !ok {
				return fmt.Errorf("queue.Consume: channel closed")
			}
			h, found := handlers[msg.Exchange+"|"+msg.RoutingKey]
			if !found {
				_ = msg.Ack(false)
				continue
			}
			start := time.Now()
			err := h(ctx, msg.Body)
			decision := Decide(err, msg.Redelivered)
			metrics.QueueDuration.Observe(time.Since(start).Seconds(), msg.RoutingKey)
			metrics.QueueHandled.Inc(msg.RoutingKey, outcome(decision, err))
			switch decision {
			case Ack:
				if err != nil {
					log.Printf("event %s dropped: %v", msg.RoutingKey, err)
				}
				_ = msg.Ack(false)
			case Requeue:
				log.Printf("event %s failed, requeue: %v", msg.RoutingKey, err)
				_ = msg.Nack(false, true)
			case DeadLetter:
				log.Printf("event %s failed twice, dead-lettering: %v", msg.RoutingKey, err)
				if dlqErr := deadLetter(ctx, ch, msg, err); dlqErr != nil {
					log.Printf("dead-letter %s: %v", msg.RoutingKey, dlqErr)
					_ = msg.Nack(false, true) // keep it rather than lose it
					continue
				}
				_ = msg.Ack(false)
			}
		}
	}
}

func outcome(d Disposition, err error) string {
	switch {
	case d == Requeue:
		return "requeue"
	case d == DeadLetter:
		return "dead"
	case err != nil:
		return "dropped"
	}
	return "ok"
}

func deadLetter(ctx context.Context, ch *amqp.Channel, msg amqp.Delivery, cause error) error {
	return ch.PublishWithContext(ctx, "", deadLetterQueue, false, false, amqp.Publishing{
		ContentType:  msg.ContentType,
		DeliveryMode: amqp.Persistent,
		MessageId:    msg.MessageId,
		Headers: amqp.Table{
			"x-original-exchange":    msg.Exchange,
			"x-original-routing-key": msg.RoutingKey,
			"x-error":                cause.Error(),
		},
		Body: msg.Body,
	})
}
