// Package consumer turns asset.events into per-user WebSocket notifications
// (ADR-001 bước 14: notification-service push kết quả cho user).
package consumer

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"time"

	amqp "github.com/rabbitmq/amqp091-go"
)

const (
	ExchangeAssetEvents     = "asset.events"
	TopicDetectionCompleted = "detection.completed"
	TopicRegistryConfirmed  = "registry.confirmed"
	queueName               = "notification-service.events"
)

// Broadcaster is the hub surface this consumer needs.
type Broadcaster interface {
	Broadcast(userID string, payload []byte)
}

// Notification is what clients receive over the socket.
type Notification struct {
	Type      string `json:"type"` // routing key of the source event
	AssetID   string `json:"asset_id"`
	Verdict   string `json:"verdict,omitempty"`
	Level     string `json:"level,omitempty"`
	TxHash    string `json:"tx_hash,omitempty"`
	Error     string `json:"error,omitempty"`
	Timestamp string `json:"timestamp"`
}

// BuildNotification maps one queue event to (recipient, message). Pure —
// tested without a broker. Events without owner_id are dropped (no recipient).
func BuildNotification(topic string, payload []byte) (string, []byte, error) {
	var evt struct {
		AssetID string `json:"asset_id"`
		OwnerID string `json:"owner_id"`
		Verdict string `json:"verdict"`
		Level   string `json:"level"`
		TxHash  string `json:"tx_hash"`
		Error   string `json:"error"`
	}
	if err := json.Unmarshal(payload, &evt); err != nil {
		return "", nil, fmt.Errorf("consumer.BuildNotification: %w", err)
	}
	if evt.OwnerID == "" {
		return "", nil, fmt.Errorf("consumer.BuildNotification: event has no owner_id")
	}
	msg, err := json.Marshal(Notification{
		Type:      topic,
		AssetID:   evt.AssetID,
		Verdict:   evt.Verdict,
		Level:     evt.Level,
		TxHash:    evt.TxHash,
		Error:     evt.Error,
		Timestamp: time.Now().UTC().Format(time.RFC3339),
	})
	if err != nil {
		return "", nil, fmt.Errorf("consumer.BuildNotification: %w", err)
	}
	return evt.OwnerID, msg, nil
}

// Run consumes detection + registry events and pushes them to the hub until
// ctx is cancelled.
func Run(ctx context.Context, rabbitURL string, hub Broadcaster) error {
	conn, err := amqp.Dial(rabbitURL)
	if err != nil {
		return fmt.Errorf("consumer.Run: dial: %w", err)
	}
	defer conn.Close()
	ch, err := conn.Channel()
	if err != nil {
		return fmt.Errorf("consumer.Run: channel: %w", err)
	}
	defer ch.Close()
	if err := ch.ExchangeDeclare(ExchangeAssetEvents, "topic", true, false, false, false, nil); err != nil {
		return fmt.Errorf("consumer.Run: declare exchange: %w", err)
	}
	q, err := ch.QueueDeclare(queueName, true, false, false, false, nil)
	if err != nil {
		return fmt.Errorf("consumer.Run: declare queue: %w", err)
	}
	for _, key := range []string{TopicDetectionCompleted, TopicRegistryConfirmed} {
		if err := ch.QueueBind(q.Name, key, ExchangeAssetEvents, false, nil); err != nil {
			return fmt.Errorf("consumer.Run: bind %s: %w", key, err)
		}
	}
	msgs, err := ch.Consume(q.Name, "", false, false, false, false, nil)
	if err != nil {
		return fmt.Errorf("consumer.Run: consume: %w", err)
	}
	log.Printf("notification consumer bound to %s", ExchangeAssetEvents)

	for {
		select {
		case <-ctx.Done():
			return nil
		case msg, ok := <-msgs:
			if !ok {
				return fmt.Errorf("consumer.Run: channel closed")
			}
			owner, payload, err := BuildNotification(msg.RoutingKey, msg.Body)
			if err != nil {
				log.Printf("dropping event %s: %v", msg.RoutingKey, err)
			} else {
				hub.Broadcast(owner, payload)
			}
			_ = msg.Ack(false)
		}
	}
}
