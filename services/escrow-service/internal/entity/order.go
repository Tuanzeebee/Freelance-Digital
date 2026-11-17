// Package entity holds escrow-service struct definitions only.
package entity

import (
	"math/big"
	"time"

	"github.com/google/uuid"
)

// Status is an order's escrow state (ADR-004 P4).
type Status string

const (
	StatusAwaitingPayment Status = "AWAITING_PAYMENT"
	StatusClaimWindow     Status = "CLAIM_WINDOW"
	StatusDisputed        Status = "DISPUTED"
	StatusCompleted       Status = "COMPLETED"
	StatusRefundPending   Status = "REFUND_PENDING"
	StatusRefunded        Status = "REFUNDED"
	StatusExpired         Status = "EXPIRED"
	StatusCancelled       Status = "CANCELLED"
)

// Rail is how the buyer pays. One order uses exactly one rail.
type Rail string

const (
	RailFiatQR        Rail = "FIAT_QR"
	RailOnchainWallet Rail = "ONCHAIN_WALLET"
)

// Currency is the unit of every money column on an order.
type Currency string

const (
	CurrencyVND     Currency = "VND"
	CurrencyAVAXWei Currency = "AVAX_WEI"
)

// Actor is who caused an order event.
type Actor string

const (
	ActorBuyer           Actor = "buyer"
	ActorSeller          Actor = "seller"
	ActorSystem          Actor = "system"
	ActorProviderWebhook Actor = "provider_webhook"
	ActorChainVerifier   Actor = "chain_verifier"
	ActorAdmin           Actor = "admin"
	ActorDisputeService  Actor = "dispute_service" // M06 decisions (ADR-006 Q3)
)

// Order is one purchase of one asset, with its money snapshot.
type Order struct {
	ID           uuid.UUID
	OrderCode    string
	BuyerID      uuid.UUID
	SellerID     uuid.UUID
	AssetID      uuid.UUID
	AssetVersion int
	Rail         Rail
	Currency     Currency

	Amount         *big.Int
	PlatformFee    *big.Int
	HoldbackAmount *big.Int
	SellerNet      *big.Int

	// Wallet rail only.
	PayerWallet string
	ChainID     int64
	Destination string
	ChainRef    []byte

	VerificationLevel string
	ClaimWindowDays   int
	HoldbackDays      int

	Status            Status
	PaymentExpiresAt  time.Time
	FundedAt          *time.Time
	ClaimWindowEndsAt *time.Time
	CompletedAt       *time.Time
	DisputeReason     string
	CreatedAt         time.Time
	UpdatedAt         time.Time

	// License snapshot (ADR-050); LicenseTier "" is a legacy order.
	LicenseTier     string
	LicenseSlots    *int // extended only: 1 = exclusive
	ProjectName     string
	TermsVersion    string // "" when no terms were accepted (legacy API callers)
	TermsAcceptedAt *time.Time
}

// License tiers (ADR-050).
const (
	LicensePersonal   = "personal"
	LicenseCommercial = "commercial"
	LicenseExtended   = "extended"
)

// Exclusive reports an Extended license sold to one buyer only.
func (o *Order) Exclusive() bool {
	return o.LicenseTier == LicenseExtended && o.LicenseSlots != nil && *o.LicenseSlots == 1
}

// OfferLicense is one license an offer sells (asset.listed licenses[]).
type OfferLicense struct {
	Tier                string
	PriceVND            *big.Int
	PriceAVAXWei        *big.Int
	Slots               *int // extended only; nil = unlimited
	AttributionRequired bool
}

// LicenseState is what an asset's orders say about its licenses, read
// under the offer lock: Extended slots held, and whether an exclusive
// license was sold (ADR-050 D3).
type LicenseState struct {
	ExtendedHeld  int
	ExclusiveSold bool
}

// OrderEvent is one append-only state change; EventHash chains to the
// previous event of the same order.
type OrderEvent struct {
	ID           uuid.UUID
	OrderID      uuid.UUID
	Seq          int
	FromStatus   Status // empty for the creation event
	ToStatus     Status
	Actor        Actor
	EvidenceHash []byte
	EventHash    []byte
	CreatedAt    time.Time
}

// Offer is the local projection of a listed asset (fdasmart.events).
type Offer struct {
	AssetID           uuid.UUID
	SellerID          uuid.UUID
	AssetVersion      int
	Title             string
	PriceVND          *big.Int // nil when not priced
	PriceAVAXWei      *big.Int
	VerificationLevel string
	Listed            bool
	OccurredAt        time.Time
	// Licenses is empty for an offer projected before ADR-050: it sells one
	// legacy license at PriceVND / PriceAVAXWei.
	Licenses []OfferLicense
}

// License returns the offered license of a tier, or nil.
func (o *Offer) License(tier string) *OfferLicense {
	for i := range o.Licenses {
		if o.Licenses[i].Tier == tier {
			return &o.Licenses[i]
		}
	}
	return nil
}

// Ledger accounts (spec §5.3). bank_clearing is the VND bank side,
// chain_clearing the AVAX treasury side.
const (
	AccountBankClearing      = "bank_clearing"
	AccountChainClearing     = "chain_clearing"
	AccountEscrowLiability   = "escrow_liability"
	AccountSellerPayable     = "seller_payable"
	AccountPlatformRevenue   = "platform_revenue"
	AccountHoldbackLiability = "holdback_liability"
	AccountBuyerRefundable   = "buyer_refundable"
	AccountReserveFund       = "reserve_fund"
	AccountUnmatchedFunds    = "unmatched_funds"
	// AccountSubscriptionRevenue holds bank money paid for plan invoices (ADR-048), owed to the
	// platform rather than to a buyer or seller.
	AccountSubscriptionRevenue = "subscription_revenue"
)

// LedgerEntry is one posting; Amount > 0 is a debit, < 0 a credit.
type LedgerEntry struct {
	TxnGroup uuid.UUID
	OrderID  *uuid.UUID
	Account  string
	Currency Currency
	Amount   *big.Int
}

// MatchStatus is how an incoming payment relates to its order (ADR-004 P6).
type MatchStatus string

const (
	MatchMatched         MatchStatus = "matched"
	MatchAmountMismatch  MatchStatus = "amount_mismatch"
	MatchWrongSender     MatchStatus = "wrong_sender"
	MatchLateAccepted    MatchStatus = "late_accepted"
	MatchLateAfterExpiry MatchStatus = "late_after_expiry"
	MatchDuplicate       MatchStatus = "duplicate_for_order"
	MatchUnmatched       MatchStatus = "unmatched"
	// MatchBilling: no order code but a valid plan invoice code (ADR-048 §3); billing-service owns it.
	MatchBilling MatchStatus = "billing"
	// MatchLicenseUnavailable: the order's license can no longer be granted
	// (Extended slots taken, or the asset's exclusive license sold): refunded.
	MatchLicenseUnavailable MatchStatus = "license_unavailable"
)

// IncomingPayment is money received on either rail, already authenticated
// (provider signature or chain verification) but not yet matched.
type IncomingPayment struct {
	Provider string // "sandbox" | "fuji"
	TxnID    string // bank transaction id | tx hash
	Rail     Rail
	Amount   *big.Int
	// FIAT_QR
	Content      string // transfer content as the bank delivered it
	PayerAccount string // sealed before storage
	PayerName    string
	ProviderRef  string // bank reference code (SePay referenceCode)
	// ONCHAIN_WALLET
	ChainRef []byte // tx data
	From     string // sender address

	ReceivedAt  time.Time
	PayloadHash []byte // SHA-256 of the raw provider/verifier payload
	Actor       Actor
}

// Payment is a stored incoming payment (admin views; payer data stays sealed).
type Payment struct {
	ID          uuid.UUID
	OrderID     *uuid.UUID
	Provider    string
	TxnID       string
	Rail        Rail
	Currency    Currency
	Amount      *big.Int
	Content     string
	PayerWallet string
	ReceivedAt  time.Time
	MatchStatus MatchStatus
}

// ChainSubmission is a buyer-reported wallet tx and its verification status.
type ChainSubmission struct {
	TxHash    string
	OrderID   uuid.UUID
	EventID   uuid.UUID
	Status    string // PENDING | CONFIRMED | REJECTED
	Reason    string
	CreatedAt time.Time
}

// PayoutAccount is where a seller is paid: BANK (VND) or EVM (AVAX). The
// account number stays sealed; only Last4 is ever shown.
type PayoutAccount struct {
	ID               uuid.UUID
	SellerID         uuid.UUID
	Kind             string // BANK | EVM
	BankBIN          string
	AccountNumberEnc []byte
	Last4            string
	AccountName      string
	WalletAddress    string
	CreatedAt        time.Time
}

// Payout kinds and account kinds.
const (
	PayoutMain     = "main"
	PayoutHoldback = "holdback"
	AccountBank    = "BANK"
	AccountEVM     = "EVM"
)

// Payout is money owed to a seller for one order (main or released holdback).
type Payout struct {
	ID          uuid.UUID
	OrderID     uuid.UUID
	Kind        string
	SellerID    uuid.UUID
	Currency    Currency
	Amount      *big.Int
	Status      string // SCHEDULED | PAID
	AccountID   *uuid.UUID
	ExecutedRef string
	ExecutedAt  *time.Time
	CreatedAt   time.Time
}

// Holdback is the part of seller_net kept after completion; Amount is what
// is still held (clawbacks take from it).
type Holdback struct {
	OrderID      uuid.UUID
	Currency     Currency
	Amount       *big.Int
	ClawedAmount *big.Int
	Status       string // HELD | RELEASED | CLAWED_BACK
	ReleaseAt    time.Time
}

// Refund is money going back to the payment it came from.
type Refund struct {
	ID          uuid.UUID
	OrderID     *uuid.UUID
	PaymentID   uuid.UUID
	Rail        Rail // of the source payment
	Currency    Currency
	Amount      *big.Int
	Reason      string
	Status      string // REQUESTED | REFUNDED | FAILED
	ExecutedRef string
	ExecutedAt  *time.Time
	CreatedAt   time.Time
}

// AnchorBatch is one Merkle root of order events written to the chain.
type AnchorBatch struct {
	ID          uuid.UUID
	MerkleRoot  []byte
	LeafCount   int
	Status      string // PENDING | ANCHORED | FAILED
	Attempts    int
	RequestedAt time.Time
	LastError   string
	ChainID     int64
	TxHash      string
	BlockNumber int64
	AnchoredBy  string // the anchor address that sent the tx
	AnchoredAt  *time.Time
}

// Policy is the escrow policy for one verification level (snapshotted per order).
type Policy struct {
	VerificationLevel string
	ClaimWindowDays   int
	HoldbackBps       int64
	HoldbackDays      int
}

// Post-release claim statuses (ADR-053, 01_DESIGN §8).
const (
	ClaimOpen      = "OPEN"
	ClaimUpheld    = "UPHELD"
	ClaimRejected  = "REJECTED"
	ClaimWithdrawn = "WITHDRAWN"
)

// PostReleaseClaim is a buyer's claim on a COMPLETED order, paid only from
// its holdback. One per order, ever.
type PostReleaseClaim struct {
	OrderID         uuid.UUID
	Currency        Currency
	RequestedAmount *big.Int
	ApprovedAmount  *big.Int // nil while OPEN
	Category        string
	Reason          string
	Status          string
	CreatedAt       time.Time
	ResolvedAt      *time.Time
}
