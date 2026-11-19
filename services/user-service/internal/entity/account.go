package entity

import (
	"time"

	"github.com/google/uuid"
)

// Account status machine (01_AUTH_WALLET.md §2.1 + D2). `guest` is not a
// status — guests simply have no JWT.
const (
	StatusPendingVerification = "pending_verification"
	StatusPendingProfile      = "pending_profile" // wallet-only account, email not yet provided (D2)
	StatusActive              = "active"
	StatusSuspended           = "suspended"
	StatusBanned              = "banned"
	StatusDeleted             = "deleted"
)

// Account is the canonical user record. Mirrors the `accounts` table.
type Account struct {
	ID            uuid.UUID  `json:"id"`
	Username      string     `json:"username"`
	Email         string     `json:"email"`
	PasswordHash  string     `json:"-"`
	AvatarURL     string     `json:"avatar_url,omitempty"`
	DisplayName   string     `json:"display_name,omitempty"`
	Bio           string     `json:"bio,omitempty"`
	PrimaryWallet string     `json:"primary_wallet,omitempty"`
	Nonce         string     `json:"-"`
	IsActive      bool       `json:"is_active"`
	IsBanned      bool       `json:"is_banned"`
	BanReason     string     `json:"ban_reason,omitempty"`
	BanUntil      *time.Time `json:"ban_until,omitempty"`
	OnChainBanned bool       `json:"on_chain_banned"`
	ViolationCnt  int        `json:"violation_count"`
	StakeAmount   string     `json:"stake_amount"`

	Status           string     `json:"status"`
	EmailVerifiedAt  *time.Time `json:"email_verified_at,omitempty"`
	TOTPEnabled      bool       `json:"totp_enabled"`
	FailedLoginCount int        `json:"-"`
	LockedUntil      *time.Time `json:"-"`
	TokenVersion     int        `json:"-"`

	CreatedAt   time.Time  `json:"created_at"`
	UpdatedAt   time.Time  `json:"updated_at"`
	LastLoginAt *time.Time `json:"last_login_at,omitempty"`
	DeletedAt   *time.Time `json:"deleted_at,omitempty"`
	// Nil until the first-sign-in survey is submitted (accounts created before
	// it existed were backfilled with created_at).
	OnboardingCompletedAt *time.Time `json:"onboarding_completed_at,omitempty"`
	// Product tours finished or skipped (entity.TourIDs, ADR-052); never nil once read.
	ToursSeen []string `json:"tours_seen"`
	// Platform terms the account agreed to (ADR-055); empty until the first acceptance.
	TermsAcceptedVersion string     `json:"terms_accepted_version"` // always sent: clients detect the feature by the key
	TermsAcceptedAt      *time.Time `json:"terms_accepted_at,omitempty"`
	// Set when the owner asks to delete the account: sign-in stops at once, data goes at purge time.
	DeletionRequestedAt *time.Time `json:"-"`
	DeletionPurgeAt     *time.Time `json:"-"`
}

// PlatformTermsVersion is the version users must accept. Raising it asks everyone again.
const PlatformTermsVersion = "2026-11"

// AccountWallet is one of many wallets owned by an account.
type AccountWallet struct {
	ID            uuid.UUID  `json:"id"`
	AccountID     uuid.UUID  `json:"account_id"`
	WalletAddress string     `json:"wallet_address"`
	WalletType    string     `json:"wallet_type"` // WalletType* below; empty = not yet observed
	ChainID       int64      `json:"chain_id"`
	Label         string     `json:"label,omitempty"`
	IsPrimary     bool       `json:"is_primary"`
	VerifiedAt    *time.Time `json:"verified_at,omitempty"`
	CreatedAt     time.Time  `json:"created_at"`
}

// account_wallets.wallet_type: the wallet software holding the address
// (display metadata, ADR-028). Embedded is set by Privy only and never changes.
const (
	WalletTypeMetaMask = "metamask"
	WalletTypeOKX      = "okx"
	WalletTypeCore     = "core"
	WalletTypeEmbedded = "embedded"
)
