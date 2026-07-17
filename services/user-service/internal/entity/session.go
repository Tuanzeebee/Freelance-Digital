package entity

import (
	"time"

	"github.com/google/uuid"
)

// RefreshToken is the persisted half of a refresh token. The raw value is
// returned to the client; only its SHA-256 hash is stored here.
//
// Rotation (spec §3.2): each /auth/refresh marks the current token used_at
// and issues a successor in the same family (prev_id chain). Presenting a
// token whose used_at is already set means theft — the whole family gets
// revoked.
type RefreshToken struct {
	ID           uuid.UUID  `json:"id"`
	AccountID    uuid.UUID  `json:"account_id"`
	TokenHash    string     `json:"-"`
	FamilyID     uuid.UUID  `json:"family_id"`
	PrevID       *uuid.UUID `json:"prev_id,omitempty"`
	TokenVersion int        `json:"-"`
	DeviceInfo   []byte     `json:"device_info,omitempty"`
	IPAddress    string     `json:"ip_address,omitempty"`
	UserAgent    string     `json:"user_agent,omitempty"`
	ExpiresAt    time.Time  `json:"expires_at"`
	UsedAt       *time.Time `json:"used_at,omitempty"`
	RevokedAt    *time.Time `json:"revoked_at,omitempty"`
	CreatedAt    time.Time  `json:"created_at"`
}

// LoginHistory rows are append-only and used by anomaly detection.
type LoginHistory struct {
	ID            int64     `json:"id"`
	AccountID     uuid.UUID `json:"account_id"`
	LoginMethod   string    `json:"login_method"`
	WalletAddress string    `json:"wallet_address,omitempty"`
	IPAddress     string    `json:"ip_address"`
	CountryCode   string    `json:"country_code,omitempty"`
	City          string    `json:"city,omitempty"`
	DeviceInfo    []byte    `json:"device_info,omitempty"`
	Success       bool      `json:"success"`
	FailReason    string    `json:"fail_reason,omitempty"`
	CreatedAt     time.Time `json:"created_at"`
}

// OutboxEvent is one row of the transactional outbox (auth_outbox). Events
// are inserted in the same DB transaction as the domain change and published
// to RabbitMQ by a background worker (spec §9).
type OutboxEvent struct {
	ID          uuid.UUID  `json:"id"`
	RoutingKey  string     `json:"routing_key"`
	Payload     []byte     `json:"payload"`
	CreatedAt   time.Time  `json:"created_at"`
	PublishedAt *time.Time `json:"published_at,omitempty"`
}
