package consumer

import "context"

// Consumer reads events from RabbitMQ and fans them out to email + WebSocket.
type Consumer interface {
	Start(ctx context.Context) error
	Stop() error
}
