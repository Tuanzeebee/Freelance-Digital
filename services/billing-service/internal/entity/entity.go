// Package entity holds billing-service structs only (ADR-048 §4).
package entity

import (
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
	Enabled            bool   `json:"-"`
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
