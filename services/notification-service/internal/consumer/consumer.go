// Package consumer reads job and asset events from RabbitMQ and hands each to the ingest usecase.
// Delivery follows dispute-service's rules: ack what is done or hopeless, requeue a transient
// failure once, then park the message in a dead-letter queue.
package consumer

import (
	"context"
	"errors"
	"fmt"
	"log"
	"time"

	amqp "github.com/rabbitmq/amqp091-go"

	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/usecase"
)

const (
	queueName       = "notification-service.events"
	deadLetterQueue = "notification-service.dlq"
	reconnectDelay  = 3 * time.Second
)

// Ingest handles one delivery. usecase.NotificationUsecase.Ingest is the implementation.
type Ingest func(ctx context.Context, exchange, routingKey string, payload []byte, messageID string) error

// exchanges are declared before binding, so the queue exists whichever producer starts first.
var exchanges = []string{usecase.ExchangeAssetEvents, usecase.ExchangePlatformEvents}

// bindings is every (exchange, routing key) the queue receives. job-service publishes with
// mandatory=true, so a job.* key missing here would be returned to it and held in its outbox.
var bindings = []struct{ exchange, key string }{
	{usecase.ExchangePlatformEvents, usecase.TopicProposalSubmitted},
	{usecase.ExchangePlatformEvents, usecase.TopicProposalWithdrawn},
	{usecase.ExchangePlatformEvents, usecase.TopicJobClosed},
	{usecase.ExchangeAssetEvents, usecase.TopicDetectionCompleted},
	{usecase.ExchangeAssetEvents, usecase.TopicRegistryConfirmed},
}

// Disposition is what the consumer does with a message after ingest ran.
type Disposition int

const (
	Ack        Disposition = iota // processed, or permanently unprocessable
	Requeue                       // transient failure, first delivery
	DeadLetter                    // transient failure after a redelivery
)

// Decide maps an ingest outcome onto a disposition.
func Decide(err error, redelivered bool) Disposition {
	switch {
	case err == nil, errors.Is(err, usecase.ErrPermanent):
		return Ack
	case !redelivered:
		return Requeue
	default:
		return DeadLetter
	}
}

// Run consumes until ctx is cancelled and returns nil then. It keeps going across broker restarts
// (and starts without a broker): after any failure it waits three seconds and connects again.
func Run(ctx context.Context, url string, ingest Ingest) error {
	for {
		err := consume(ctx, url, ingest)
		if ctx.Err() != nil {
			return nil
		}
		log.Printf("notification consumer stopped, reconnecting: %v", err)
		select {
		case <-ctx.Done():
			return nil
		case <-time.After(reconnectDelay):
		}
	}
}

// consume runs one broker session: connect, declare, bind, then dispatch deliveries until ctx is
// cancelled (nil) or the channel closes (error).
func consume(ctx context.Context, url string, ingest Ingest) error {
	conn, err := amqp.Dial(url)
	if err != nil {
		return fmt.Errorf("consumer.consume: dial: %w", err)
	}
	defer conn.Close()
	ch, err := conn.Channel()
	if err != nil {
		return fmt.Errorf("consumer.consume: channel: %w", err)
	}
	defer ch.Close()
	if err := ch.Qos(1, 0, false); err != nil {
		return fmt.Errorf("consumer.consume: qos: %w", err)
	}
	for _, ex := range exchanges {
		if err := ch.ExchangeDeclare(ex, "topic", true, false, false, false, nil); err != nil {
			return fmt.Errorf("consumer.consume: declare exchange %s: %w", ex, err)
		}
	}
	if _, err := ch.QueueDeclare(deadLetterQueue, true, false, false, false, nil); err != nil {
		return fmt.Errorf("consumer.consume: declare dlq: %w", err)
	}
	q, err := ch.QueueDeclare(queueName, true, false, false, false, nil)
	if err != nil {
		return fmt.Errorf("consumer.consume: declare queue: %w", err)
	}
	for _, b := range bindings {
		if err := ch.QueueBind(q.Name, b.key, b.exchange, false, nil); err != nil {
			return fmt.Errorf("consumer.consume: bind %s/%s: %w", b.exchange, b.key, err)
		}
	}
	msgs, err := ch.Consume(q.Name, "", false, false, false, false, nil)
	if err != nil {
		return fmt.Errorf("consumer.consume: consume: %w", err)
	}
	log.Printf("notification consumer: %s bound to %d routing keys", queueName, len(bindings))

	for {
		select {
		case <-ctx.Done():
			return nil
		case msg, ok := <-msgs:
			if !ok {
				return errors.New("consumer.consume: channel closed")
			}
			err := ingest(ctx, msg.Exchange, msg.RoutingKey, msg.Body, msg.MessageId)
			switch Decide(err, msg.Redelivered) {
			case Ack:
				if err != nil { // log the key and the reason, never the payload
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
