package entity

import (
	"math/big"
	"time"

	"github.com/google/uuid"
)

// ContractOrder marks a wallet order as held by ProvaEscrow (ADR-054).
type ContractOrder struct {
	OrderID         uuid.UUID
	ChainID         int64
	Contract        string
	SellerWallet    string
	SellerAccountID uuid.UUID
	QuoteDeadline   time.Time
	QuoteSignature  string // "" until blockchain-service has signed
	CreatedAt       time.Time
}

// Chain dispatch kinds and statuses.
const (
	DispatchRelease = "release"
	DispatchRefund  = "refund"

	DispatchSent      = "DISPATCHED"
	DispatchSucceeded = "SUCCEEDED"
	DispatchFailed    = "FAILED"
)

// ChainDispatch is one release or refund sent to the relayer.
type ChainDispatch struct {
	CommandID     uuid.UUID
	Kind          string
	OrderID       uuid.UUID
	PayoutID      *uuid.UUID
	RefundID      *uuid.UUID
	SellerAmount  *big.Int
	Fee           *big.Int
	Amount        *big.Int
	Status        string
	TxHash        string
	Reason        string
	Attempts      int
	NextAttemptAt time.Time
	CreatedAt     time.Time
	UpdatedAt     time.Time
}

// EscrowLookup is an unpaid contract order the sweep asks about.
type EscrowLookup struct {
	OrderID       uuid.UUID
	ChainID       int64
	ChainRef      []byte
	Buyer         string
	Seller        string
	Amount        *big.Int
	QuoteSigned   bool
	QuoteDeadline time.Time
}

// Top-up statuses.
const (
	TopupCreated   = "CREATED"
	TopupConfirmed = "CONFIRMED"
	TopupSent      = "SENT"
	TopupFailed    = "FAILED"
	TopupExpired   = "EXPIRED"
)

// WalletTopup is one testnet top-up through the Sandbox Bank page.
type WalletTopup struct {
	ID          uuid.UUID
	AccountID   uuid.UUID
	ChainID     int64
	Address     string
	Amount      *big.Int
	TokenHash   []byte
	Status      string
	TxHash      string
	Reason      string
	ExpiresAt   time.Time
	ConfirmedAt *time.Time
	CreatedAt   time.Time
	UpdatedAt   time.Time
}

// WalletActivity is one row of an account's testnet history.
type WalletActivity struct {
	Kind      string // topup | payment | release | refund
	ChainID   int64
	AmountWei string
	Address   string
	TxHash    string
	Status    string
	OrderID   *uuid.UUID
	At        time.Time
}
