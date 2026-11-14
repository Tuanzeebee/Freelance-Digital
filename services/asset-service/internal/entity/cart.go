package entity

import (
	"time"

	"github.com/google/uuid"
)

// Reasons a cart item cannot be bought (ADR-047), in precedence order.
const (
	CartDeleted  = "DELETED"
	CartOwned    = "OWNED"
	CartFrozen   = "FROZEN"
	CartUnlisted = "UNLISTED"
)

// CartItem is one line of GET /me/cart. The price is the asset's current one.
type CartItem struct {
	AssetID           uuid.UUID  `json:"asset_id"`
	Title             string     `json:"title"`
	Category          string     `json:"category"`
	AssetType         string     `json:"asset_type"`
	CoverImageID      *uuid.UUID `json:"cover_image_id"` // first approved image
	SellerID          uuid.UUID  `json:"seller_id"`
	PriceVND          *int64     `json:"price_vnd"`
	Available         bool       `json:"available"`
	UnavailableReason *string    `json:"unavailable_reason"`
	AddedAt           time.Time  `json:"added_at"`
}
