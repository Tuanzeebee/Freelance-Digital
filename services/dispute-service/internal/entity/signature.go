package entity

import (
	"math/big"
	"time"

	"github.com/google/uuid"
)

// ArbiterWallet is a staff wallet allowed to sign decisions once a second
// admin approved it (table dispute.arbiter_wallets, 01_DESIGN §6.3).
type ArbiterWallet struct {
	ID           uuid.UUID  `json:"id"`
	AccountID    uuid.UUID  `json:"account_id"`
	Address      string     `json:"address"` // 0x + 40 lowercase hex
	RegNonce     *big.Int   `json:"-"`
	RegDeadline  time.Time  `json:"-"`
	ProofSig     []byte     `json:"-"`
	RegisteredAt time.Time  `json:"registered_at"`
	ApprovedBy   *uuid.UUID `json:"approved_by,omitempty"`
	ValidFrom    *time.Time `json:"valid_from,omitempty"`
	RevokedBy    *uuid.UUID `json:"revoked_by,omitempty"`
	RevokedAt    *time.Time `json:"revoked_at,omitempty"`
}

// State is pending, active or revoked (revoked also covers a rejected registration).
func (w *ArbiterWallet) State() string {
	switch {
	case w.RevokedAt != nil:
		return "revoked"
	case w.ValidFrom != nil:
		return "active"
	}
	return "pending"
}

// ValidAt: valid_from ≤ t < coalesce(revoked_at, +∞).
func (w *ArbiterWallet) ValidAt(t time.Time) bool {
	return w.ValidFrom != nil && !t.Before(*w.ValidFrom) && (w.RevokedAt == nil || t.Before(*w.RevokedAt))
}

// DecisionSignature is one staff EIP-712 signature on a ruling (table
// dispute.decision_signatures, append-only).
type DecisionSignature struct {
	ID              uuid.UUID
	CaseID          uuid.UUID
	Action          uint8
	SignerAccount   uuid.UUID
	ArbiterWalletID uuid.UUID
	SignerAddress   string
	Outcome         uint8
	Amount          *big.Int
	Currency        string
	EvidenceHash    []byte
	Nonce           *big.Int
	Deadline        int64
	TypedDataHash   []byte
	Signature       []byte
	SignedAt        time.Time
	// ChainID and DomainSalt: the EIP-712 domain the signature was verified
	// under. DomainSalt is nil on rows signed before migration 0009.
	ChainID    int64
	DomainSalt []byte
}
