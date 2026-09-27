package queue

import (
	"context"
	"errors"
)

// Publisher publishes one message to an exchange. messageID is the outbox
// row id, so consumers can dedupe redeliveries.
type Publisher interface {
	Publish(ctx context.Context, exchange, routingKey string, body []byte, messageID string) error
}

// ErrPermanent marks a handler error that redelivery cannot fix (bad payload,
// invalid transition, duplicate/out-of-order event). The consumer logs and
// acks it; any other error is retried once and then parked in the DLQ.
var ErrPermanent = errors.New("permanent")
