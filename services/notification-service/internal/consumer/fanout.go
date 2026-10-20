package consumer

// Multi-pod fan-out (spec D9). The durable consumer stores a notification on whichever pod took the
// event, but the recipient's sockets may sit on any pod. So the storing pod publishes
// notification.created, and each pod's own queue hands it to that pod's hub.

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"sync"

	"github.com/google/uuid"
	amqp "github.com/rabbitmq/amqp091-go"

	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/usecase"
)

// TopicNotificationCreated carries one stored notification to every pod.
const TopicNotificationCreated = "notification.created"

// Broadcaster delivers a payload to one user's sockets on this pod; *websocket.Hub is it.
type Broadcaster interface {
	Broadcast(userID string, payload []byte)
}

// fanoutMessage is the body of notification.created.
type fanoutMessage struct {
	RecipientID  uuid.UUID       `json:"recipient_id"`
	Notification json.RawMessage `json:"notification"`
}

// socketMessage is what a client receives.
type socketMessage struct {
	Type         string          `json:"type"`
	Notification json.RawMessage `json:"notification"`
}

func encodeFanout(n entity.Notification) ([]byte, error) {
	raw, err := json.Marshal(n)
	if err == nil {
		raw, err = json.Marshal(fanoutMessage{RecipientID: n.RecipientID, Notification: raw})
	}
	if err != nil {
		return nil, fmt.Errorf("consumer.encodeFanout: %w", err)
	}
	return raw, nil
}

// decodeFanout returns the recipient and the socket payload of a notification.created body.
func decodeFanout(body []byte) (string, []byte, error) {
	var m fanoutMessage
	if err := json.Unmarshal(body, &m); err != nil {
		return "", nil, fmt.Errorf("consumer.decodeFanout: %w", err)
	}
	if m.RecipientID == uuid.Nil || len(m.Notification) == 0 {
		return "", nil, errors.New("consumer.decodeFanout: recipient_id or notification missing")
	}
	payload, err := json.Marshal(socketMessage{Type: "notification", Notification: m.Notification})
	if err != nil {
		return "", nil, fmt.Errorf("consumer.decodeFanout: %w", err)
	}
	return m.RecipientID.String(), payload, nil
}

// FanoutPublisher is the usecase.Pusher: it publishes each stored notification as
// notification.created on fdasmart.events. It uses no publisher confirms and no mandatory flag,
// and a failure is only logged: the row is already stored, so a lost publish costs the live push
// and the web shows the notification on its next fetch. It dials on the first Push and again after
// the connection dies.
type FanoutPublisher struct {
	url  string
	mu   sync.Mutex
	conn *amqp.Connection
	ch   *amqp.Channel
}

// NewFanoutPublisher returns a publisher for url. It does not dial.
func NewFanoutPublisher(url string) *FanoutPublisher {
	return &FanoutPublisher{url: url}
}

// Push publishes n; errors are logged, never returned.
func (p *FanoutPublisher) Push(ctx context.Context, n entity.Notification) {
	body, err := encodeFanout(n)
	if err == nil {
		err = p.publish(ctx, body)
	}
	if err != nil {
		log.Printf("notification %s not fanned out, live push lost: %v", n.ID, err)
	}
}

func (p *FanoutPublisher) publish(ctx context.Context, body []byte) error {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.ch == nil || p.ch.IsClosed() {
		if p.conn == nil || p.conn.IsClosed() {
			conn, err := dial(p.url)
			if err != nil {
				return fmt.Errorf("consumer.FanoutPublisher: %w", err)
			}
			p.conn = conn
		}
		ch, err := p.conn.Channel()
		if err != nil {
			return fmt.Errorf("consumer.FanoutPublisher: open channel: %w", err)
		}
		p.ch = ch
	}
	err := p.ch.PublishWithContext(ctx, usecase.ExchangePlatformEvents, TopicNotificationCreated, false, false,
		amqp.Publishing{ContentType: "application/json", Body: body})
	if err != nil {
		return fmt.Errorf("consumer.FanoutPublisher: publish: %w", err)
	}
	return nil
}

// RunFanout feeds this pod's hub until ctx is cancelled, reconnecting three seconds after the
// broker connection dies. Its queue is server-named, exclusive and auto-delete: one per pod, gone
// with the connection, so a dead pod leaves nothing behind.
func RunFanout(ctx context.Context, url string, b Broadcaster) {
	reconnect(ctx, "notification fan-out", func() error { return fanout(ctx, url, b) })
}

func fanout(ctx context.Context, url string, b Broadcaster) error {
	conn, err := dial(url)
	if err != nil {
		return fmt.Errorf("consumer.fanout: %w", err)
	}
	defer conn.Close()
	ch, err := conn.Channel()
	if err != nil {
		return fmt.Errorf("consumer.fanout: channel: %w", err)
	}
	defer ch.Close()
	if err := ch.ExchangeDeclare(usecase.ExchangePlatformEvents, "topic", true, false, false, false, nil); err != nil {
		return fmt.Errorf("consumer.fanout: declare exchange: %w", err)
	}
	q, err := ch.QueueDeclare("", false, true, true, false, nil)
	if err != nil {
		return fmt.Errorf("consumer.fanout: declare queue: %w", err)
	}
	if err := ch.QueueBind(q.Name, TopicNotificationCreated, usecase.ExchangePlatformEvents, false, nil); err != nil {
		return fmt.Errorf("consumer.fanout: bind: %w", err)
	}
	// auto-ack: a live push is not retried; the stored row is the durable copy
	msgs, err := ch.Consume(q.Name, "", true, true, false, false, nil)
	if err != nil {
		return fmt.Errorf("consumer.fanout: consume: %w", err)
	}
	for {
		select {
		case <-ctx.Done():
			return nil
		case msg, ok := <-msgs:
			if !ok {
				return errors.New("consumer.fanout: channel closed")
			}
			user, payload, err := decodeFanout(msg.Body)
			if err != nil {
				log.Printf("notification.created dropped: %v", err)
				continue
			}
			b.Broadcast(user, payload)
		}
	}
}
