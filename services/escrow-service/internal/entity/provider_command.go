package entity

import (
	"math/big"
	"time"

	"github.com/google/uuid"
)

// Provider command statuses (ADR-038 D5, docs/escrow/01_DESIGN.md §4.3).
// FAILED is set only by an admin resolution; every other dead end is NEEDS_ADMIN.
const (
	CmdPending    = "PENDING"
	CmdInFlight   = "IN_FLIGHT"
	CmdUnknown    = "UNKNOWN"
	CmdSucceeded  = "SUCCEEDED"
	CmdFailed     = "FAILED"
	CmdNeedsAdmin = "NEEDS_ADMIN"
)

// ProviderCommand is one attempt to execute a payout through the provider.
// OrderID, Amount and Currency come from its payout.
type ProviderCommand struct {
	ID                uuid.UUID
	PayoutID          uuid.UUID
	AccountID         uuid.UUID // who is paid, fixed at creation
	CreatedBy         *uuid.UUID
	Provider          string
	Status            string
	ProviderRef       string
	LastError         string // short code, never personal data
	Sends, Lookups    int
	LeaseUntil        *time.Time
	NextAttemptAt     time.Time
	CreatedAt         time.Time
	UpdatedAt         time.Time
	ResolvedBy        *uuid.UUID
	ResolvedAt        *time.Time
	ResolutionOutcome string

	OrderID  uuid.UUID
	Amount   *big.Int
	Currency Currency
}
