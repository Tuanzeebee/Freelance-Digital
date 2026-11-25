// Package consumer reads job and asset events from RabbitMQ and hands each to the ingest usecase.
// Delivery follows dispute-service's rules: ack what is done or hopeless, requeue a transient
// failure once (three seconds later), then park the message in a dead-letter queue.
package consumer

import (
	"context"
	"errors"
	"fmt"
	"log"
	neturl "net/url"
	"time"

	amqp "github.com/rabbitmq/amqp091-go"

	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/usecase"
)

const (
	queueName       = "notification-service.events"
	deadLetterQueue = "notification-service.dlq"
	reconnectDelay  = 3 * time.Second
	dialTimeout     = 5 * time.Second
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
	// wave 1: bound before job-service emits them (spec 2026-10-20-dot1 D19)
	{usecase.ExchangePlatformEvents, usecase.TopicProposalRejected},
	{usecase.ExchangePlatformEvents, usecase.TopicInvitationCreated},
	{usecase.ExchangePlatformEvents, usecase.TopicJobUpdated},
	{usecase.ExchangePlatformEvents, usecase.TopicNDAVersionCreated},
	// wave 2: deployed before the job-service that emits them (HANDOVER job-service rule 30)
	{usecase.ExchangePlatformEvents, usecase.TopicContractSent},
	{usecase.ExchangePlatformEvents, usecase.TopicContractChanged},
	{usecase.ExchangePlatformEvents, usecase.TopicContractPartySigned},
	{usecase.ExchangePlatformEvents, usecase.TopicContractSigned},
	{usecase.ExchangePlatformEvents, usecase.TopicContractDeclined},
	{usecase.ExchangePlatformEvents, usecase.TopicContractCancelled},
	// wave 2 part B: bound before job-service emits it (rule 30)
	{usecase.ExchangePlatformEvents, usecase.TopicBoardChanged},
	// Đợt 3 part B: bound before job-service emits them (rule 30)
	{usecase.ExchangePlatformEvents, usecase.TopicContractTerminated},
	{usecase.ExchangePlatformEvents, usecase.TopicContractTerminationResponse},
	{usecase.ExchangePlatformEvents, usecase.TopicJobReopened},
	// Đợt 3 part C: start plan, progress, reminder and warning (bound before job-service emits them)
	{usecase.ExchangePlatformEvents, usecase.TopicContractStartPlanned},
	{usecase.ExchangePlatformEvents, usecase.TopicContractProgress},
	{usecase.ExchangePlatformEvents, usecase.TopicContractReminder},
	{usecase.ExchangePlatformEvents, usecase.TopicContractOverdue},
	// deliveries (docs/planning/delivery-milestone 05 §5): bound before job-service emits them (rule 30)
	{usecase.ExchangePlatformEvents, usecase.TopicDeliverySubmitted},
	{usecase.ExchangePlatformEvents, usecase.TopicDeliveryRevisionRequested},
	{usecase.ExchangePlatformEvents, usecase.TopicDeliveryAccepted},
	{usecase.ExchangePlatformEvents, usecase.TopicContractCompleted},
	// milestone payment records (ADR-062 G10): bound before job-service emits them (rule 30)
	{usecase.ExchangePlatformEvents, usecase.TopicPaymentDeclared},
	{usecase.ExchangePlatformEvents, usecase.TopicPaymentConfirmed},
	{usecase.ExchangePlatformEvents, usecase.TopicPaymentContested},
	// dispute-service (ADR-006): disputes to their parties, violations to the seller. It publishes
	// without mandatory, so nothing is held back while notification-service is not deployed.
	{usecase.ExchangePlatformEvents, usecase.TopicDisputeOpened},
	{usecase.ExchangePlatformEvents, usecase.TopicDisputeSellerResponded},
	{usecase.ExchangePlatformEvents, usecase.TopicDisputeEscalated},
	{usecase.ExchangePlatformEvents, usecase.TopicDisputeDecided},
	{usecase.ExchangePlatformEvents, usecase.TopicDisputeAppealed},
	{usecase.ExchangePlatformEvents, usecase.TopicDisputeResolved},
	{usecase.ExchangePlatformEvents, usecase.TopicDisputeWithdrawn},
	{usecase.ExchangePlatformEvents, usecase.TopicViolationFrozen},
	{usecase.ExchangePlatformEvents, usecase.TopicViolationUnfrozen},
	{usecase.ExchangePlatformEvents, usecase.TopicViolationRejected},
	{usecase.ExchangePlatformEvents, usecase.TopicViolationEnforced},
	{usecase.ExchangePlatformEvents, usecase.TopicViolationClosed},
	{usecase.ExchangePlatformEvents, usecase.TopicViolationRestored},
	// account deletion (ADR-055), from user-service
	{usecase.ExchangePlatformEvents, usecase.TopicAccountDeletionRequested},
	{usecase.ExchangePlatformEvents, usecase.TopicAccountDeleted},
	// plans (ADR-048 §8), from billing-service
	{usecase.ExchangePlatformEvents, usecase.TopicRenewalDue},
	{usecase.ExchangePlatformEvents, usecase.TopicSubscriptionActivated},
	{usecase.ExchangePlatformEvents, usecase.TopicSubscriptionExpired},
	{usecase.ExchangePlatformEvents, usecase.TopicPaymentMismatch},
	{usecase.ExchangePlatformEvents, usecase.TopicTopupSent},
	{usecase.ExchangePlatformEvents, usecase.TopicTopupFailed},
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
	reconnect(ctx, "notification consumer", func() error { return consume(ctx, url, ingest) })
	return nil
}

// reconnect runs session until ctx is cancelled, starting it again three seconds after it fails.
func reconnect(ctx context.Context, name string, session func() error) {
	for {
		err := session()
		if ctx.Err() != nil {
			return
		}
		log.Printf("%s stopped, reconnecting: %v", name, err)
		select {
		case <-ctx.Done():
			return
		case <-time.After(reconnectDelay):
		}
	}
}

// dial connects to the broker. Its error never quotes the URL, which holds the broker password
// (a *url.Error from parsing a malformed one would).
func dial(url string) (*amqp.Connection, error) {
	conn, err := amqp.DialConfig(url, amqp.Config{Dial: amqp.DefaultDial(dialTimeout)})
	if err != nil {
		var bad *neturl.Error
		if errors.As(err, &bad) {
			err = bad.Err
		}
		return nil, fmt.Errorf("dial: %w", err)
	}
	return conn, nil
}

// consume runs one broker session: connect, declare, bind, then dispatch deliveries until ctx is
// cancelled (nil) or the channel closes (error).
func consume(ctx context.Context, url string, ingest Ingest) error {
	conn, err := dial(url)
	if err != nil {
		return fmt.Errorf("consumer.consume: %w", err)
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
				requeue(ctx, msg, reconnectDelay)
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

// requeue nacks msg back onto the queue after delay, or at once when ctx is cancelled. With
// prefetch 1 the redelivery comes straight back, so without the wait a database restart of a few
// seconds would dead-letter every event that arrives during it.
func requeue(ctx context.Context, msg amqp.Delivery, delay time.Duration) {
	t := time.NewTimer(delay)
	defer t.Stop()
	select {
	case <-ctx.Done():
	case <-t.C:
	}
	_ = msg.Nack(false, true)
}

func deadLetter(ctx context.Context, ch *amqp.Channel, msg amqp.Delivery, cause error) error {
	err := ch.PublishWithContext(ctx, "", deadLetterQueue, false, false, amqp.Publishing{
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
	if err != nil {
		return fmt.Errorf("consumer.deadLetter: %w", err)
	}
	return nil
}
