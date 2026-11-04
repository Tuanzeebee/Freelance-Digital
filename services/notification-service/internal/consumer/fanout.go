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
	"time"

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

// fanoutMessage is the body of notification.created. A stored notification has no Type; a live
// signal (usecase.Signal) has its Type and the ContractID it is about, and no Notification.
type fanoutMessage struct {
	RecipientID    uuid.UUID       `json:"recipient_id"`
	Notification   json.RawMessage `json:"notification,omitempty"`
	Type           string          `json:"type,omitempty"`
	ContractID     uuid.UUID       `json:"contract_id,omitzero"`
	ConversationID uuid.UUID       `json:"conversation_id,omitzero"`
	Event          string          `json:"event,omitempty"`
	From           uuid.UUID       `json:"from,omitzero"`
	Data           json.RawMessage `json:"data,omitempty"`
}

// signalMessage is what a client receives for a signal.
type signalMessage struct {
	Type       string    `json:"type"`
	ContractID uuid.UUID `json:"contract_id"`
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

func encodeSignal(s usecase.Signal) ([]byte, error) {
	raw, err := json.Marshal(fanoutMessage{RecipientID: s.RecipientID, Type: s.Type, ContractID: s.ContractID})
	if err != nil {
		return nil, fmt.Errorf("consumer.encodeSignal: %w", err)
	}
	return raw, nil
}

// decodeFanout returns the recipient and the socket payload of a notification.created body.
func decodeFanout(body []byte) (string, []byte, error) {
	var m fanoutMessage
	if err := json.Unmarshal(body, &m); err != nil {
		return "", nil, fmt.Errorf("consumer.decodeFanout: %w", err)
	}
	if m.Type == "chat.event" {
		if m.RecipientID == uuid.Nil || m.ConversationID == uuid.Nil || m.From == uuid.Nil || !usecase.ChatEventAllowed(m.Event) {
			return "", nil, errors.New("consumer.decodeFanout: bad chat event")
		}
		payload, err := json.Marshal(struct {
			Type           string          `json:"type"`
			ConversationID uuid.UUID       `json:"conversation_id"`
			From           uuid.UUID       `json:"from"`
			Data           json.RawMessage `json:"data,omitempty"`
		}{m.Event, m.ConversationID, m.From, m.Data})
		if err != nil {
			return "", nil, fmt.Errorf("consumer.decodeFanout: %w", err)
		}
		return m.RecipientID.String(), payload, nil
	}
	if m.Type == "chat.changed" {
		if m.RecipientID == uuid.Nil || m.ConversationID == uuid.Nil {
			return "", nil, errors.New("consumer.decodeFanout: bad chat signal")
		}
		payload, err := json.Marshal(struct {
			Type           string    `json:"type"`
			ConversationID uuid.UUID `json:"conversation_id"`
		}{m.Type, m.ConversationID})
		if err != nil {
			return "", nil, fmt.Errorf("consumer.decodeFanout: %w", err)
		}
		return m.RecipientID.String(), payload, nil
	}
	if m.Type == "notifications.changed" {
		if m.RecipientID == uuid.Nil {
			return "", nil, errors.New("consumer.decodeFanout: missing notification recipient")
		}
		return m.RecipientID.String(), []byte(`{"type":"notifications.changed"}`), nil
	}
	if m.Type != "" { // a signal: only the types this service sends
		if m.RecipientID == uuid.Nil || m.ContractID == uuid.Nil || m.Type != usecase.SignalBoardChanged {
			return "", nil, errors.New("consumer.decodeFanout: bad signal")
		}
		payload, err := json.Marshal(signalMessage{Type: m.Type, ContractID: m.ContractID})
		if err != nil {
			return "", nil, fmt.Errorf("consumer.decodeFanout: %w", err)
		}
		return m.RecipientID.String(), payload, nil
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

// Signal publishes s the same way; errors are logged, never returned.
func (p *FanoutPublisher) Signal(ctx context.Context, s usecase.Signal) {
	body, err := encodeSignal(s)
	if err == nil {
		err = p.publish(ctx, body)
	}
	if err != nil {
		log.Printf("signal %s for contract %s not fanned out: %v", s.Type, s.ContractID, err)
	}
}

func (p *FanoutPublisher) publish(ctx context.Context, body []byte) error {
	return p.publishTopic(ctx, TopicNotificationCreated, body)
}

func (p *FanoutPublisher) PresenceSeen(ctx context.Context, id uuid.UUID, at time.Time) error {
	body, err := json.Marshal(struct {
		AccountID uuid.UUID `json:"account_id"`
		At        time.Time `json:"at"`
	}{id, at})
	if err != nil {
		return fmt.Errorf("consumer.PresenceSeen: %w", err)
	}
	return p.publishTopic(ctx, "user.presence_seen", body)
}

func (p *FanoutPublisher) publishTopic(ctx context.Context, topic string, body []byte) error {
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
	err := p.ch.PublishWithContext(ctx, usecase.ExchangePlatformEvents, topic, false, false,
		amqp.Publishing{ContentType: "application/json", DeliveryMode: amqp.Persistent, Body: body})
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

// ChatChanged nudges every pod; REST recovers durable messages after reconnect.
func (p *FanoutPublisher) ChatChanged(ctx context.Context, recipient, conversation uuid.UUID) {
	body, err := json.Marshal(fanoutMessage{RecipientID: recipient, Type: "chat.changed", ConversationID: conversation})
	if err == nil {
		err = p.publish(ctx, body)
	}
	if err != nil {
		log.Printf("chat live push failed: %v", err)
	}
}

func (p *FanoutPublisher) NotificationsChanged(ctx context.Context, recipient uuid.UUID) {
	body, err := json.Marshal(fanoutMessage{RecipientID: recipient, Type: "notifications.changed"})
	if err == nil {
		err = p.publish(ctx, body)
	}
	if err != nil {
		log.Printf("notification read push failed: %v", err)
	}
}

// ChatEvent publishes an ephemeral chat event (typing, call signalling) for recipient's sockets.
// Nothing is stored: a lost publish only loses the live event.
func (p *FanoutPublisher) ChatEvent(ctx context.Context, recipient, conversation, from uuid.UUID, event string, data json.RawMessage) {
	body, err := json.Marshal(fanoutMessage{RecipientID: recipient, Type: "chat.event", ConversationID: conversation, From: from, Event: event, Data: data})
	if err == nil {
		err = p.publish(ctx, body)
	}
	if err != nil {
		log.Printf("chat event %s not fanned out: %v", event, err)
	}
}
