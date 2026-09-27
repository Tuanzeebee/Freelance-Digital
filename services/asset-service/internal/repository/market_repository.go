package repository

import (
	"context"
	"fmt"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/repository/sqlcdb"
)

// Marketplace sort orders for ListListed.
const (
	SortNewest    = "newest"
	SortPriceAsc  = "price_asc"
	SortPriceDesc = "price_desc"
	SortPopular   = "popular"
)

// MetadataPatch is an owner edit; nil fields are left unchanged.
type MetadataPatch struct {
	Title, Description, Category, License *string
	Tags                                  []string // nil = unchanged
	PriceVND                              *int64
	PriceAVAXWei                          *string
}

// ListQuery is one keyset page of LISTED assets. The After* fields come from
// the previous page's last row (nil = first page).
type ListQuery struct {
	Sort                string
	Category, AssetType *string
	AfterListedAt       *time.Time
	AfterPrice          *int64
	AfterPopularity     *int64
	AfterID             uuid.UUID
	Limit               int32
}

func (r *pgAssetRepository) UpdateMetadata(ctx context.Context, id, ownerID uuid.UUID, expected time.Time, p MetadataPatch, events ...OutboxEvent) error {
	err := r.inTx(ctx, func(q *sqlcdb.Queries) error {
		n, err := q.UpdateAssetMetadata(ctx, sqlcdb.UpdateAssetMetadataParams{
			ID: id, OwnerID: ownerID, ExpectedUpdatedAt: expected,
			Title: p.Title, Description: p.Description, Category: p.Category, Tags: p.Tags,
			License: p.License, PriceVnd: p.PriceVND, PriceAvaxWei: p.PriceAVAXWei,
		})
		if err != nil {
			return err
		}
		if n == 0 {
			return ErrStaleState
		}
		return insertEvents(ctx, q, events)
	})
	if err != nil {
		return fmt.Errorf("pgAssetRepository.UpdateMetadata: %w", err)
	}
	return nil
}

func (r *pgAssetRepository) SetSaleStatus(ctx context.Context, id, ownerID uuid.UUID, from, to string, events ...OutboxEvent) error {
	err := r.inTx(ctx, func(q *sqlcdb.Queries) error {
		n, err := q.SetSaleStatus(ctx, sqlcdb.SetSaleStatusParams{ID: id, OwnerID: ownerID, FromStatus: from, ToStatus: to})
		if err != nil {
			return err
		}
		if n == 0 {
			return ErrStaleState
		}
		return insertEvents(ctx, q, events)
	})
	if err != nil {
		return fmt.Errorf("pgAssetRepository.SetSaleStatus: %w", err)
	}
	return nil
}

func (r *pgAssetRepository) ListListed(ctx context.Context, lq ListQuery) ([]*entity.Asset, error) {
	var rows []sqlcdb.AssetRow
	var err error
	switch lq.Sort {
	case SortPriceAsc:
		rows, err = r.q.ListListedPriceAsc(ctx, sqlcdb.ListListedPriceAscParams{
			Category: lq.Category, AssetType: lq.AssetType, AfterPrice: lq.AfterPrice, AfterID: lq.AfterID, PageSize: lq.Limit})
	case SortPriceDesc:
		rows, err = r.q.ListListedPriceDesc(ctx, sqlcdb.ListListedPriceDescParams{
			Category: lq.Category, AssetType: lq.AssetType, AfterPrice: lq.AfterPrice, AfterID: lq.AfterID, PageSize: lq.Limit})
	case SortPopular:
		rows, err = r.q.ListListedPopular(ctx, sqlcdb.ListListedPopularParams{
			Category: lq.Category, AssetType: lq.AssetType, AfterPopularity: lq.AfterPopularity, AfterID: lq.AfterID, PageSize: lq.Limit})
	default:
		rows, err = r.q.ListListedNewest(ctx, sqlcdb.ListListedNewestParams{
			Category: lq.Category, AssetType: lq.AssetType, AfterListedAt: lq.AfterListedAt, AfterID: lq.AfterID, PageSize: lq.Limit})
	}
	return toEntities(rows, err, "ListListed")
}

func (r *pgAssetRepository) ListOwner(ctx context.Context, ownerID uuid.UUID, status *string, afterCreated *time.Time, afterID uuid.UUID, limit int32) ([]*entity.Asset, error) {
	rows, err := r.q.ListOwnerAssets(ctx, sqlcdb.ListOwnerAssetsParams{
		OwnerID: ownerID, Status: status, AfterCreatedAt: afterCreated, AfterID: afterID, PageSize: limit})
	return toEntities(rows, err, "ListOwner")
}

func (r *pgAssetRepository) ListAllListed(ctx context.Context, afterID uuid.UUID, limit int32) ([]*entity.Asset, error) {
	rows, err := r.q.ListAllListed(ctx, sqlcdb.ListAllListedParams{AfterID: afterID, PageSize: limit})
	return toEntities(rows, err, "ListAllListed")
}

func (r *pgAssetRepository) ListCategories(ctx context.Context) ([]entity.Category, error) {
	rows, err := r.q.ListCategories(ctx)
	if err != nil {
		return nil, fmt.Errorf("pgAssetRepository.ListCategories: %w", err)
	}
	out := make([]entity.Category, len(rows))
	for i, c := range rows {
		out[i] = entity.Category{Slug: c.Slug, NameVI: c.NameVi, NameEN: c.NameEn, ParentSlug: c.ParentSlug}
	}
	return out, nil
}

func toEntities(rows []sqlcdb.AssetRow, err error, op string) ([]*entity.Asset, error) {
	if err != nil {
		return nil, fmt.Errorf("pgAssetRepository.%s: %w", op, err)
	}
	out := make([]*entity.Asset, 0, len(rows))
	for _, row := range rows {
		a, err := toEntity(row, nil, op)
		if err != nil {
			return nil, err
		}
		out = append(out, a)
	}
	return out, nil
}
