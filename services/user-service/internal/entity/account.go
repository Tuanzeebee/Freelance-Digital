package entity

import (
	"time"

	"github.com/google/uuid"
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
	CreatedAt     time.Time  `json:"created_at"`
	UpdatedAt     time.Time  `json:"updated_at"`
	LastLoginAt   *time.Time `json:"last_login_at,omitempty"`
	DeletedAt     *time.Time `json:"deleted_at,omitempty"`
}

// AccountWallet is one of many wallets owned by an account.
type AccountWallet struct {
	ID            uuid.UUID  `json:"id"`
	AccountID     uuid.UUID  `json:"account_id"`
	WalletAddress string     `json:"wallet_address"`
	WalletType    string     `json:"wallet_type"`
	IsPrimary     bool       `json:"is_primary"`
	VerifiedAt    *time.Time `json:"verified_at,omitempty"`
	CreatedAt     time.Time  `json:"created_at"`
}
