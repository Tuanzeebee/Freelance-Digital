package entity

import (
	"time"

	"github.com/google/uuid"
)

// TOTPSecret mirrors totp_secrets — the AES-256-GCM-sealed shared secret for
// RFC 6238 codes plus the anti-replay watermark (spec §2.5 / §6.5).
type TOTPSecret struct {
	AccountID       uuid.UUID  `json:"account_id"`
	SecretEncrypted []byte     `json:"-"`
	Nonce           []byte     `json:"-"`
	ConfirmedAt     *time.Time `json:"confirmed_at,omitempty"`
	LastUsedStep    *int64     `json:"-"`
	CreatedAt       time.Time  `json:"created_at"`
}

// RecoveryCode is one single-use 2FA backup code (argon2id-hashed).
type RecoveryCode struct {
	ID        uuid.UUID  `json:"id"`
	AccountID uuid.UUID  `json:"account_id"`
	CodeHash  string     `json:"-"`
	UsedAt    *time.Time `json:"used_at,omitempty"`
}
