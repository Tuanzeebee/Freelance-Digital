// Package entity holds notification-service's plain structs.
package entity

import (
	"time"

	"github.com/google/uuid"
)

// Notification is one event for one recipient. The text is not stored (spec D5): the web renders
// Kind + Data in the user's language. RecipientID and SourceEventID stay server-side; a user only
// ever sees their own rows, and the source id is the producer's outbox id.
type Notification struct {
	ID            uuid.UUID      `json:"id"`
	RecipientID   uuid.UUID      `json:"-"`
	Kind          string         `json:"kind"`
	Data          map[string]any `json:"data"`
	SourceEventID string         `json:"-"`
	CreatedAt     time.Time      `json:"created_at"`
	ReadAt        *time.Time     `json:"read_at"`
}
