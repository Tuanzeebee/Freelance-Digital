package usecase

import (
	"context"
	"errors"
	"fmt"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/repository"
)

// CartLimit is the most items one cart holds (ADR-047).
const CartLimit = 50

var (
	// ErrNotForSale means the asset is not LISTED (paused, frozen, draft…).
	ErrNotForSale = errors.New("asset not for sale")
	// ErrOwnAsset means the buyer is the seller.
	ErrOwnAsset = errors.New("own asset")
	// ErrAlreadyOwned means the buyer already holds an active entitlement.
	ErrAlreadyOwned = errors.New("asset already owned")
)

// CartUsecase keeps a buyer's marketplace cart. Paying stays one escrow order
// per asset (ADR-047): the cart only remembers what to buy.
type CartUsecase struct {
	assets repository.AssetRepository
	cart   repository.CartRepository
}

// NewCartUsecase constructs a CartUsecase.
func NewCartUsecase(assets repository.AssetRepository, cart repository.CartRepository) *CartUsecase {
	return &CartUsecase{assets: assets, cart: cart}
}

// List returns the buyer's cart, newest first; never nil.
func (u *CartUsecase) List(ctx context.Context, buyerID uuid.UUID) ([]entity.CartItem, error) {
	rows, err := u.cart.ListCart(ctx, buyerID)
	if err != nil {
		return nil, fmt.Errorf("usecase.CartUsecase.List: %w", err)
	}
	items := make([]entity.CartItem, 0, len(rows))
	for _, r := range rows {
		a := r.Asset
		item := entity.CartItem{AssetID: a.ID, Title: a.Title, Category: a.Category, AssetType: a.AssetType,
			SellerID: a.OwnerID, License: r.License, AddedAt: r.AddedAt}
		if l := a.LicenseFor(r.License); l != nil {
			item.PriceVND = &l.PriceVND
		}
		if imgs := a.PublicImages(); len(imgs) > 0 {
			item.CoverImageID = &imgs[0].ID
		}
		if reason := unavailable(r); reason != "" {
			item.UnavailableReason = &reason
		} else {
			item.Available = true
		}
		items = append(items, item)
	}
	return items, nil
}

func unavailable(r repository.CartRow) string {
	switch {
	case r.Asset.DeletedAt != nil:
		return entity.CartDeleted
	case r.Owned:
		return entity.CartOwned
	case r.Frozen:
		return entity.CartFrozen
	case r.Asset.SaleStatus != entity.SaleListed:
		return entity.CartUnlisted
	case r.Asset.LicenseFor(r.License) == nil:
		return entity.CartLicenseUnavailable
	}
	return ""
}

// Add puts a LISTED asset that the buyer neither sells nor owns in the cart
// with the picked license ("" = the cheapest one), or switches its line to
// that license; false when it was already there with it.
func (u *CartUsecase) Add(ctx context.Context, buyerID, assetID uuid.UUID, license string) (bool, error) {
	a, err := u.assets.GetByID(ctx, assetID)
	if err != nil {
		return false, fmt.Errorf("usecase.CartUsecase.Add: %w", err)
	}
	switch {
	case a.OwnerID == buyerID:
		return false, ErrOwnAsset
	case a.SaleStatus != entity.SaleListed:
		return false, ErrNotForSale
	}
	if license == "" {
		license = a.License // the cheapest tier once licenses are priced (ADR-050 D4)
	}
	if a.LicenseFor(license) == nil {
		return false, &ValidationError{"license", "this asset does not offer that license"}
	}
	// Owning the license already adds nothing; Commercial is bought once per
	// end product (ADR-050 D1).
	if license != entity.LicenseCommercial {
		owned, err := u.assets.OwnsLicense(ctx, assetID, buyerID, license)
		if err != nil {
			return false, fmt.Errorf("usecase.CartUsecase.Add: %w", err)
		}
		if owned {
			return false, ErrAlreadyOwned
		}
	}
	added, err := u.cart.AddToCart(ctx, buyerID, assetID, license, CartLimit)
	if err != nil {
		return false, fmt.Errorf("usecase.CartUsecase.Add: %w", err)
	}
	return added, nil
}

// Remove drops one asset; absent is not an error.
func (u *CartUsecase) Remove(ctx context.Context, buyerID, assetID uuid.UUID) error {
	if err := u.cart.RemoveFromCart(ctx, buyerID, assetID); err != nil {
		return fmt.Errorf("usecase.CartUsecase.Remove: %w", err)
	}
	return nil
}

// Clear empties the buyer's cart.
func (u *CartUsecase) Clear(ctx context.Context, buyerID uuid.UUID) error {
	if err := u.cart.ClearCart(ctx, buyerID); err != nil {
		return fmt.Errorf("usecase.CartUsecase.Clear: %w", err)
	}
	return nil
}
