package repository

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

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
	// Licenses replaces the whole asset_licenses set (ADR-050); nil = unchanged.
	Licenses []entity.AssetLicense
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
	// IncludeDemo adds the listings of sandbox sellers (sandbox viewers, ADR-054).
	IncludeDemo bool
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
		if p.Licenses != nil {
			if err := replaceLicenses(ctx, q, id, p.Licenses); err != nil {
				return err
			}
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

func (r *pgAssetRepository) ListedAssetIDs(ctx context.Context, ownerID uuid.UUID) ([]uuid.UUID, error) {
	rows, err := r.pool.Query(ctx,
		`SELECT id FROM assets WHERE owner_id = $1 AND sale_status = 'LISTED' AND deleted_at IS NULL`, ownerID)
	if err != nil {
		return nil, fmt.Errorf("pgAssetRepository.ListedAssetIDs: %w", err)
	}
	ids, err := pgx.CollectRows(rows, pgx.RowTo[uuid.UUID])
	if err != nil {
		return nil, fmt.Errorf("pgAssetRepository.ListedAssetIDs: %w", err)
	}
	return ids, nil
}

func (r *pgAssetRepository) PauseListed(ctx context.Context, assetID uuid.UUID, delisted OutboxEvent) (bool, error) {
	paused := false
	err := r.inTx(ctx, func(q *sqlcdb.Queries) error {
		n, err := q.PauseFrozen(ctx, assetID)
		if err != nil {
			return fmt.Errorf("pause asset: %w", err)
		}
		if n == 0 {
			return nil
		}
		paused = true
		return insertEvents(ctx, q, []OutboxEvent{delisted})
	})
	if err != nil {
		return false, fmt.Errorf("pgAssetRepository.PauseListed: %w", err)
	}
	return paused, nil
}

func (r *pgAssetRepository) Freeze(ctx context.Context, assetID, caseID uuid.UUID, delisted OutboxEvent) (bool, error) {
	frozen := false
	err := r.inTx(ctx, func(q *sqlcdb.Queries) error {
		sale, err := q.LockSaleStatus(ctx, assetID)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil // deleted meanwhile: nothing on sale to freeze
		}
		if err != nil {
			return err
		}
		wasListed := sale == entity.SaleListed
		n, err := q.InsertFreeze(ctx, sqlcdb.InsertFreezeParams{AssetID: assetID, CaseID: caseID, WasListed: wasListed})
		if err != nil || n == 0 {
			return err
		}
		frozen = true
		if !wasListed {
			return nil
		}
		if _, err := q.PauseFrozen(ctx, assetID); err != nil {
			return err
		}
		return insertEvents(ctx, q, []OutboxEvent{delisted})
	})
	if err != nil {
		return false, fmt.Errorf("pgAssetRepository.Freeze: %w", err)
	}
	return frozen, nil
}

func (r *pgAssetRepository) Unfreeze(ctx context.Context, assetID, caseID uuid.UUID, listed OutboxEvent) (bool, error) {
	relisted := false
	err := r.inTx(ctx, func(q *sqlcdb.Queries) error {
		if _, err := q.LockSaleStatus(ctx, assetID); err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return err
		}
		was, err := q.DeleteFreeze(ctx, sqlcdb.DeleteFreezeParams{AssetID: assetID, CaseID: caseID})
		if err != nil || len(was) == 0 || !was[0] {
			return err // not frozen by this case, or the seller had paused it
		}
		n, err := q.RelistUnfrozen(ctx, assetID)
		if err != nil || n == 0 {
			return err
		}
		relisted = true
		return insertEvents(ctx, q, []OutboxEvent{listed})
	})
	if err != nil {
		return false, fmt.Errorf("pgAssetRepository.Unfreeze: %w", err)
	}
	return relisted, nil
}

func (r *pgAssetRepository) RemoveForViolation(ctx context.Context, assetID uuid.UUID, delisted OutboxEvent) (bool, error) {
	removed := false
	err := r.inTx(ctx, func(q *sqlcdb.Queries) error {
		sale, err := q.LockSaleStatus(ctx, assetID)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil // already removed
		}
		if err != nil {
			return err
		}
		if _, err := q.RemoveForViolation(ctx, assetID); err != nil {
			return err
		}
		if err := q.DeleteAssetFreezes(ctx, assetID); err != nil {
			return err
		}
		removed = true
		if sale != entity.SaleListed {
			return nil
		}
		return insertEvents(ctx, q, []OutboxEvent{delisted})
	})
	if err != nil {
		return false, fmt.Errorf("pgAssetRepository.RemoveForViolation: %w", err)
	}
	return removed, nil
}

func (r *pgAssetRepository) RestoreAfterAppeal(ctx context.Context, assetID uuid.UUID) (bool, error) {
	n, err := r.q.RestoreAfterAppeal(ctx, assetID)
	if err != nil {
		return false, fmt.Errorf("pgAssetRepository.RestoreAfterAppeal: %w", err)
	}
	return n == 1, nil
}

func (r *pgAssetRepository) IsFrozen(ctx context.Context, assetID uuid.UUID) (bool, error) {
	frozen, err := r.q.IsFrozen(ctx, assetID)
	if err != nil {
		return false, fmt.Errorf("pgAssetRepository.IsFrozen: %w", err)
	}
	return frozen, nil
}

func (r *pgAssetRepository) ListListed(ctx context.Context, lq ListQuery) ([]*entity.Asset, error) {
	var rows []sqlcdb.AssetRow
	var err error
	switch lq.Sort {
	case SortPriceAsc:
		rows, err = r.q.ListListedPriceAsc(ctx, sqlcdb.ListListedPriceAscParams{
			IncludeDemo: lq.IncludeDemo, Category: lq.Category, AssetType: lq.AssetType, AfterPrice: lq.AfterPrice, AfterID: lq.AfterID, PageSize: lq.Limit})
	case SortPriceDesc:
		rows, err = r.q.ListListedPriceDesc(ctx, sqlcdb.ListListedPriceDescParams{
			IncludeDemo: lq.IncludeDemo, Category: lq.Category, AssetType: lq.AssetType, AfterPrice: lq.AfterPrice, AfterID: lq.AfterID, PageSize: lq.Limit})
	case SortPopular:
		rows, err = r.q.ListListedPopular(ctx, sqlcdb.ListListedPopularParams{
			IncludeDemo: lq.IncludeDemo, Category: lq.Category, AssetType: lq.AssetType, AfterPopularity: lq.AfterPopularity, AfterID: lq.AfterID, PageSize: lq.Limit})
	default:
		rows, err = r.q.ListListedNewest(ctx, sqlcdb.ListListedNewestParams{
			IncludeDemo: lq.IncludeDemo, Category: lq.Category, AssetType: lq.AssetType, AfterListedAt: lq.AfterListedAt, AfterID: lq.AfterID, PageSize: lq.Limit})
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

// replaceLicenses swaps an asset's license set inside the caller's transaction.
func replaceLicenses(ctx context.Context, q *sqlcdb.Queries, assetID uuid.UUID, ls []entity.AssetLicense) error {
	if err := q.DeleteAssetLicenses(ctx, assetID); err != nil {
		return fmt.Errorf("replaceLicenses: %w", err)
	}
	for _, l := range ls {
		var slots *int16
		if l.Slots != nil {
			s := int16(*l.Slots)
			slots = &s
		}
		if l.WarrantyAt == nil {
			return errors.New("replaceLicenses: license without warranty")
		}
		err := q.InsertAssetLicense(ctx, sqlcdb.InsertAssetLicenseParams{
			AssetID: assetID, Tier: l.Tier, PriceVnd: l.PriceVND, PriceAvaxWei: l.PriceAVAXWei, Slots: slots,
			AttributionRequired: l.AttributionRequired, PriorLicenses: l.PriorLicenses,
			PriorLicensesNote: l.PriorLicensesNote, WarrantyAt: *l.WarrantyAt,
		})
		if err != nil {
			return fmt.Errorf("replaceLicenses: %s: %w", l.Tier, err)
		}
	}
	return nil
}
