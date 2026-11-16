package entity

import (
	"encoding/json"
	"time"

	"github.com/google/uuid"
)

// Reviewer sides (reviews.role_of_reviewer).
const (
	ReviewSideBuyer  = "buyer"
	ReviewSideSeller = "seller"
)

// Review is one rating a transaction party left for the other (profile-7).
// Mirrors the `reviews` table; reviewer fields are denormalized on reads (D4:
// reviewer identity is public).
type Review struct {
	ID             uuid.UUID `json:"id"`
	EscrowID       uuid.UUID `json:"escrow_id"`
	ReviewerID     uuid.UUID `json:"reviewer_id"`
	RevieweeID     uuid.UUID `json:"reviewee_id"`
	RoleOfReviewer string    `json:"role_of_reviewer"`
	Rating         int16     `json:"rating"`
	Comment        string    `json:"comment,omitempty"`
	IsHidden       bool      `json:"-"`
	CreatedAt      time.Time `json:"created_at"`

	// read-path denormalization from the reviewer's profile
	ReviewerUsername    string `json:"reviewer_username,omitempty"`
	ReviewerDisplayName string `json:"reviewer_display_name,omitempty"`
}

// ReviewEligibility is the anti-fraud gate row written ONLY by the
// escrow.completed consumer (§2.4, §4.4). POST /reviews trusts nothing else.
type ReviewEligibility struct {
	Currency       string    `json:"currency,omitempty"`
	Amount         string    `json:"amount,omitempty"`
	SellerNet      string    `json:"seller_net,omitempty"`
	EscrowID       uuid.UUID `json:"escrow_id"`
	BuyerID        uuid.UUID `json:"buyer_id"`
	SellerID       uuid.UUID `json:"seller_id"`
	CompletedAt    time.Time `json:"completed_at"`
	BuyerReviewed  bool      `json:"buyer_reviewed"`
	SellerReviewed bool      `json:"seller_reviewed"`
	ReviewDeadline time.Time `json:"review_deadline"`
}

// Portfolio item kinds (portfolio_items.kind).
const (
	PortfolioNFTOwned    = "nft_owned"
	PortfolioAssetSold   = "asset_sold"
	PortfolioAssetListed = "asset_listed"
	// PortfolioAssetRegistered is an asset registered on chain (asset.registered); it stays.
	PortfolioAssetRegistered = "asset_registered"
)

// PortfolioItem is one materialized on-chain/platform fact about a profile
// (profile-3). Written by event consumers/indexer only — never by a request-
// path RPC (§6.1).
type PortfolioItem struct {
	ID           uuid.UUID       `json:"id"`
	ProfileID    uuid.UUID       `json:"-"`
	Kind         string          `json:"kind"`
	AssetID      *uuid.UUID      `json:"asset_id,omitempty"`
	NFTContract  string          `json:"nft_contract,omitempty"`
	TokenID      string          `json:"token_id,omitempty"`
	Title        string          `json:"title,omitempty"`
	ThumbnailURL string          `json:"thumbnail_url,omitempty"`
	TxHash       string          `json:"tx_hash,omitempty"`
	ChainID      int64           `json:"chain_id,omitempty"`
	OccurredAt   *time.Time      `json:"occurred_at,omitempty"`
	Metadata     json.RawMessage `json:"metadata,omitempty"`
}
