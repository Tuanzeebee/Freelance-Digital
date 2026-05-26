package entity

import (
	"time"

	"github.com/google/uuid"
)

// RefreshToken is the persisted half of a refresh token. The raw value is
// returned to the client; only its SHA-256 hash is stored here.
type RefreshToken struct {
	ID         uuid.UUID  `json:"id"`
	AccountID  uuid.UUID  `json:"account_id"`
	TokenHash  string     `json:"-"`
	DeviceInfo []byte     `json:"device_info,omitempty"`
	IPAddress  string     `json:"ip_address,omitempty"`
	ExpiresAt  time.Time  `json:"expires_at"`
	RevokedAt  *time.Time `json:"revoked_at,omitempty"`
	CreatedAt  time.Time  `json:"created_at"`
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
