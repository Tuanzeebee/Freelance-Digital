package entity

import (
	"time"

	"github.com/google/uuid"
)

// Asset status values — the Pha 0→2 state machine from ADR-001 §2.5.
// Bước 1 only ever writes StatusPending; later steps transition the rest.
const (
	StatusPending     = "PENDING"
	StatusDetecting   = "DETECTING"
	StatusPassed      = "PASSED"
	StatusRejected    = "REJECTED"
	StatusHold        = "HOLD"
	StatusRegistering = "REGISTERING"
	StatusRegistered  = "REGISTERED"
	StatusFailed      = "FAILED"
)

// Asset is a digital asset registered on the platform (bảng assets).
type Asset struct {
	ID          uuid.UUID  `json:"id"`
	OwnerID     uuid.UUID  `json:"owner_id"`
	ContentHash string     `json:"content_hash"`
	CID         string     `json:"cid,omitempty"`
	Title       string     `json:"title,omitempty"`
	Status      string     `json:"status"`
	Version     int        `json:"version"`
	ParentHash  string     `json:"parent_hash,omitempty"`
	SizeBytes   int64      `json:"size_bytes"`
	FileCount   int        `json:"file_count"`
	CreatedAt   time.Time  `json:"created_at"`
	UpdatedAt   time.Time  `json:"updated_at"`
	DeletedAt   *time.Time `json:"-"`
}
