// Package entity holds billing-service structs only (ADR-048 §4).
package entity

import (
	"encoding/json"
	"time"

	"github.com/google/uuid"
)

// Plan codes.
const (
	PlanFree = "free"
	PlanPlus = "plus"
	PlanPro  = "pro"
)

// Plan is one row of billing.plans. ProjectLimit nil means unlimited.
type Plan struct {
	Code              string `json:"code"`
	PriceVND          int64  `json:"price_vnd"`
	IntroPriceVND     *int64 `json:"intro_price_vnd"`
	PeriodDays        int    `json:"period_days"`
	ProjectLimit      *int   `json:"project_limit"`
	OverflowGraceDays int    `json:"overflow_grace_days"`
	KYCBonusSlots     int    `json:"kyc_bonus_slots"`
	ProfileBonusSlots int    `json:"profile_bonus_slots"`
	PeriodCredits     int    `json:"period_credits"`
	StripePriceID     string `json:"-"`
}

// AIAction is one row of billing.ai_actions: the credit price of an AI action.
type AIAction struct {
	Code               string `json:"code"`
	ShortCost          int    `json:"short_cost"`
	LongCost           int    `json:"long_cost"`
	LongThresholdChars int    `json:"long_threshold_chars"`
	MaxInputChars      int    `json:"max_input_chars"`
	Enabled            bool   `json:"enabled"`
}

// Account is billing's projection of a user-service account.
type Account struct {
	ID               uuid.UUID
	KYCVerified      bool
	ProfileComplete  bool
	IntroUsedAt      *time.Time
	StripeCustomerID string
}

// Wallet is one row of billing.credit_wallets.
type Wallet struct {
	AccountID     uuid.UUID `json:"-"`
	Balance       int       `json:"balance"`
	Held          int       `json:"held"`
	PeriodGranted int       `json:"period_granted"`
	PeriodUsed    int       `json:"period_used"`
	PeriodStart   time.Time `json:"period_start"`
	PeriodEnd     time.Time `json:"period_end"`
}

// Subscription statuses and rails.
const (
	SubActive  = "active"
	SubGrace   = "grace"
	SubExpired = "expired"

	RailVietQR = "vietqr"
	RailStripe = "stripe"
	RailManual = "manual" // granted by an admin: no invoice, no payer
)

// Subscription is one row of billing.subscriptions.
type Subscription struct {
	ID                 uuid.UUID  `json:"id"`
	AccountID          uuid.UUID  `json:"-"`
	PlanCode           string     `json:"plan"`
	Rail               string     `json:"rail"`
	Status             string     `json:"status"`
	CurrentPeriodStart time.Time  `json:"current_period_start"`
	CurrentPeriodEnd   time.Time  `json:"current_period_end"`
	GraceEndsAt        *time.Time `json:"grace_ends_at"`
	Renew              bool       `json:"renew"`
	// StripeSubscriptionID links a Stripe-rail plan to its Stripe subscription; empty otherwise.
	StripeSubscriptionID string `json:"-"`
}

// CreditTx is one row of billing.credit_transactions.
type CreditTx struct {
	ID           int64      `json:"id"`
	Kind         string     `json:"kind"`
	Amount       int        `json:"amount"`
	GenerationID *uuid.UUID `json:"generation_id"`
	Reason       string     `json:"reason"`
	CreatedAt    time.Time  `json:"created_at"`
}

// PageQuery selects one numbered page of an account's list (credits, invoices, plan history).
// From is inclusive, To exclusive; nil leaves that side open. Asc lists the oldest first.
type PageQuery struct {
	Page, Size int
	From, To   *time.Time
	Asc        bool
}

// Invoice kinds and statuses.
const (
	InvoiceNew     = "new"
	InvoiceRenewal = "renewal"
	InvoiceUpgrade = "upgrade"

	InvoiceOpen    = "open"
	InvoicePaid    = "paid"
	InvoiceExpired = "expired"
	InvoiceVoid    = "void"
)

// Invoice is one row of billing.invoices: one payment to collect, its amount fixed when opened.
type Invoice struct {
	ID             uuid.UUID  `json:"id"`
	Number         string     `json:"number"`
	AccountID      uuid.UUID  `json:"-"`
	SubscriptionID *uuid.UUID `json:"subscription_id"`
	IdempotencyKey string     `json:"-"`
	Kind           string     `json:"kind"`
	PlanCode       string     `json:"plan"`
	Rail           string     `json:"rail"`
	AmountVND      int64      `json:"amount_vnd"`
	IsIntro        bool       `json:"is_intro"`
	PaymentCode    string     `json:"payment_code,omitempty"`
	Status         string     `json:"status"`
	ExpiresAt      time.Time  `json:"expires_at"`
	PaidAt         *time.Time `json:"paid_at"`
	BuyerName      string     `json:"buyer_name,omitempty"`
	BuyerTaxCode   string     `json:"buyer_tax_code,omitempty"`
	BuyerAddress   string     `json:"buyer_address,omitempty"`
	CreatedAt      time.Time  `json:"created_at"`
	// StripeInvoiceID is the Stripe invoice that pays a Stripe upgrade or renewal; empty otherwise.
	StripeInvoiceID string `json:"-"`
}

// SubscriptionTx is one row of the payment and plan-change history.
type SubscriptionTx struct {
	ID             int64      `json:"id"`
	AccountID      *uuid.UUID `json:"account_id"`
	SubscriptionID *uuid.UUID `json:"subscription_id"`
	InvoiceID      *uuid.UUID `json:"invoice_id"`
	Kind           string     `json:"kind"`
	Provider       string     `json:"provider"`
	ProviderTxnID  string     `json:"provider_txn_id"`
	AmountVND      *int64     `json:"amount_vnd"`
	PlanFrom       string     `json:"plan_from"`
	PlanTo         string     `json:"plan_to"`
	Actor          string     `json:"actor"`
	Note           string     `json:"note"`
	CreatedAt      time.Time  `json:"created_at"`
}

// Generation statuses.
const (
	GenPending   = "pending"
	GenSucceeded = "succeeded"
	GenFailed    = "failed"
)

// Generation is one paid AI run (ADR-048 §6). Output is kept 24 hours.
type Generation struct {
	ID         uuid.UUID  `json:"id"`
	AccountID  uuid.UUID  `json:"-"`
	Action     string     `json:"action"`
	Cost       int        `json:"cost"`
	Status     string     `json:"status"`
	Output     string     `json:"output,omitempty"`
	ErrorCode  string     `json:"error_code,omitempty"`
	CreatedAt  time.Time  `json:"created_at"`
	FinishedAt *time.Time `json:"finished_at"`
	InputHash  []byte     `json:"-"`
	// Receipt is billing's signed proof for a draft (ADR-060 §9); only on reads of draftable results.
	Receipt string `json:"receipt,omitempty"`
}

// AuditEntry is one billing.admin_audit row: an admin write with its reason and before/after state.
type AuditEntry struct {
	ID        int64           `json:"id"`
	AdminID   uuid.UUID       `json:"admin_id"`
	Action    string          `json:"action"`
	AccountID *uuid.UUID      `json:"account_id"`
	Target    string          `json:"target"`
	Before    json.RawMessage `json:"before"`
	After     json.RawMessage `json:"after"`
	Reason    string          `json:"reason"`
	CreatedAt time.Time       `json:"created_at"`
}

// Quote statuses (ADR-060).
const (
	QuotePending   = "pending"
	QuoteConfirmed = "confirmed"
	QuoteConsumed  = "consumed"
	QuoteExpired   = "expired"
	QuoteCancelled = "cancelled"
)

// Quote is a priced AI run an MCP client asked for, waiting for a human's confirmation.
type Quote struct {
	ID             uuid.UUID  `json:"quote_id"`
	AccountID      uuid.UUID  `json:"-"`
	Action         string     `json:"action"`
	Input          string     `json:"-"`
	Lang           string     `json:"lang"`
	InputHash      []byte     `json:"-"`
	Cost           int        `json:"cost"`
	ClientID       string     `json:"client_id"`
	Status         string     `json:"status"`
	ConfirmChannel *string    `json:"confirm_channel"`
	CreatedAt      time.Time  `json:"created_at"`
	ExpiresAt      time.Time  `json:"expires_at"`
	ConfirmedAt    *time.Time `json:"confirmed_at"`
	ConsumedAt     *time.Time `json:"consumed_at"`
	GenerationID   *uuid.UUID `json:"generation_id"`
}
