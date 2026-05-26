package entity

import (
	"time"

	"github.com/google/uuid"
)

// AuditLog status values.
const (
	AuditStatusSuccess      = "SUCCESS"
	AuditStatusFailed       = "FAILED"
	AuditStatusUnauthorized = "UNAUTHORIZED"
)

// AuditLog is one row in the partitioned audit_logs table. Most fields are
// optional — only Action and CreatedAt are guaranteed non-zero.
type AuditLog struct {
	ID            int64      `json:"id"`
	AccountID     *uuid.UUID `json:"account_id,omitempty"`
	WalletAddress string     `json:"wallet_address,omitempty"`
	IPAddress     string     `json:"ip_address,omitempty"`
	UserAgent     string     `json:"user_agent,omitempty"`
	Action        string     `json:"action"`
	ResourceType  string     `json:"resource_type,omitempty"`
	ResourceID    string     `json:"resource_id,omitempty"`
	OldValue      []byte     `json:"old_value,omitempty"`
	NewValue      []byte     `json:"new_value,omitempty"`
	Metadata      []byte     `json:"metadata,omitempty"`
	TxHash        string     `json:"tx_hash,omitempty"`
	Status        string     `json:"status"`
	ErrorMessage  string     `json:"error_message,omitempty"`
	CreatedAt     time.Time  `json:"created_at"`
}
