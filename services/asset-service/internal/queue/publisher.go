package queue

import "context"

// Publisher publishes asset events (created, updated) to RabbitMQ.
type Publisher interface {
	Publish(ctx context.Context, topic string, payload []byte) error
}
