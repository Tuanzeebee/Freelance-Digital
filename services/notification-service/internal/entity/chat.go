package entity

import (
	"github.com/google/uuid"
	"time"
)

type PresenceState struct {
	Online bool
	Seen   time.Time
}

type ChatUser struct {
	Username   string     `json:"username"`
	ID         uuid.UUID  `json:"id"`
	Name       string     `json:"name"`
	Online     *bool      `json:"online"`
	LastSeenAt *time.Time `json:"last_seen_at"`
}
type Conversation struct {
	ID          uuid.UUID `json:"id"`
	Peer        ChatUser  `json:"peer"`
	LastMessage string    `json:"last_message"`
	Unread      int       `json:"unread"`
	PeerRead    int64     `json:"peer_read"`
	UpdatedAt   time.Time `json:"updated_at"`
}
type ChatMessage struct {
	Notification   *Notification `json:"-"`
	ID             uuid.UUID     `json:"id"`
	ConversationID uuid.UUID     `json:"conversation_id"`
	SenderID       uuid.UUID     `json:"sender_id"`
	ClientID       uuid.UUID     `json:"client_id"`
	Sequence       int64         `json:"sequence"`
	Body           string        `json:"body"`
	CreatedAt      time.Time     `json:"created_at"`
}
