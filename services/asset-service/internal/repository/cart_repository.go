package repository

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/repository/sqlcdb"
)

// ErrCartFull means the buyer's cart already holds the maximum number of items.
var ErrCartFull = errors.New("cart full")

// CartRow is one cart line with what decides whether it can still be bought.
type CartRow struct {
	Asset   *entity.Asset // DeletedAt is set when the asset was soft-deleted
	Frozen  bool
	Owned   bool   // the buyer holds an active entitlement
	License string // the tier the buyer picked (ADR-050)
	AddedAt time.Time
}

// CartRepository stores marketplace carts (ADR-047).
type CartRepository interface {
	// ListCart returns the buyer's cart, newest first, deleted assets included.
	ListCart(ctx context.Context, buyerID uuid.UUID) ([]CartRow, error)
	// AddToCart adds an asset with the picked license, or switches the line
	// to that license; false when it was already there with it, ErrCartFull
	// when a new line does not fit in limit items.
	AddToCart(ctx context.Context, buyerID, assetID uuid.UUID, license string, limit int) (bool, error)
	RemoveFromCart(ctx context.Context, buyerID, assetID uuid.UUID) error
	ClearCart(ctx context.Context, buyerID uuid.UUID) error
}

// NewCartRepository returns the Postgres cart store (same tables as the assets).
func NewCartRepository(pool *pgxpool.Pool) CartRepository {
	return &pgAssetRepository{pool: pool, q: sqlcdb.New(pool)}
}

func (r *pgAssetRepository) ListCart(ctx context.Context, buyerID uuid.UUID) ([]CartRow, error) {
	rows, err := r.q.ListCart(ctx, buyerID)
	if err != nil {
		return nil, fmt.Errorf("pgAssetRepository.ListCart: %w", err)
	}
	out := make([]CartRow, 0, len(rows))
	for _, row := range rows {
		a, err := toEntity(row.AssetRow, nil, "ListCart")
		if err != nil {
			return nil, err
		}
		out = append(out, CartRow{Asset: a, Frozen: row.Frozen, Owned: row.Owned, License: row.CartLicense, AddedAt: row.AddedAt})
	}
	return out, nil
}

func (r *pgAssetRepository) AddToCart(ctx context.Context, buyerID, assetID uuid.UUID, license string, limit int) (bool, error) {
	n, err := r.q.AddCartItem(ctx, sqlcdb.AddCartItemParams{BuyerID: buyerID, AssetID: assetID, License: license, MaxItems: int32(limit)})
	if err != nil {
		return false, fmt.Errorf("pgAssetRepository.AddToCart: %w", err)
	}
	if n > 0 {
		return true, nil
	}
	in, err := r.q.CartItemExists(ctx, sqlcdb.CartItemExistsParams{BuyerID: buyerID, AssetID: assetID})
	if err != nil {
		return false, fmt.Errorf("pgAssetRepository.AddToCart: %w", err)
	}
	if !in {
		return false, ErrCartFull
	}
	return false, nil
}

func (r *pgAssetRepository) RemoveFromCart(ctx context.Context, buyerID, assetID uuid.UUID) error {
	if err := r.q.RemoveCartItem(ctx, sqlcdb.RemoveCartItemParams{BuyerID: buyerID, AssetID: assetID}); err != nil {
		return fmt.Errorf("pgAssetRepository.RemoveFromCart: %w", err)
	}
	return nil
}

func (r *pgAssetRepository) ClearCart(ctx context.Context, buyerID uuid.UUID) error {
	if err := r.q.ClearCart(ctx, buyerID); err != nil {
		return fmt.Errorf("pgAssetRepository.ClearCart: %w", err)
	}
	return nil
}
