package repository

import (
	"context"
	"fmt"
	"net/netip"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/repository/sqlcdb"
)

// Grant is one paid order turning into a download right.
type Grant struct {
	AssetID, AccountID, OrderID uuid.UUID
	AssetVersion                int
	PaidAt                      time.Time
	RevenueVND                  int64
	RevenueWei                  string // decimal, "0" on the fiat rail
}

// DailyTraffic is one asset-day of counters from the Redis snapshot.
type DailyTraffic struct {
	AssetID                                 uuid.UUID
	Day                                     time.Time
	Views, Unique, PreviewClicks, BuyClicks int
}

// GrantEntitlement records the right and the sale atomically; false when the
// order was already processed.
func (r *pgAssetRepository) GrantEntitlement(ctx context.Context, g Grant) (bool, error) {
	var granted bool
	err := r.inTx(ctx, func(q *sqlcdb.Queries) error {
		n, err := q.GrantEntitlement(ctx, sqlcdb.GrantEntitlementParams{
			AssetID: g.AssetID, AccountID: g.AccountID, OrderID: g.OrderID, AssetVersion: i32(g.AssetVersion)})
		if err != nil || n == 0 {
			return err
		}
		granted = true
		// A paid asset leaves the buyer's cart (ADR-047).
		if err := q.RemoveCartItemByGrant(ctx, sqlcdb.RemoveCartItemByGrantParams{AccountID: g.AccountID, AssetID: g.AssetID}); err != nil {
			return err
		}
		return q.AddSale(ctx, sqlcdb.AddSaleParams{AssetID: g.AssetID, Day: g.PaidAt.UTC(),
			RevenueVnd: g.RevenueVND, RevenueWei: g.RevenueWei})
	})
	if err != nil {
		return false, fmt.Errorf("pgAssetRepository.GrantEntitlement: %w", err)
	}
	return granted, nil
}

func (r *pgAssetRepository) HasEntitlement(ctx context.Context, assetID, accountID uuid.UUID) (bool, error) {
	ok, err := r.q.HasEntitlement(ctx, sqlcdb.HasEntitlementParams{AssetID: assetID, AccountID: accountID})
	if err != nil {
		return false, fmt.Errorf("pgAssetRepository.HasEntitlement: %w", err)
	}
	return ok, nil
}

func (r *pgAssetRepository) RevokeEntitlement(ctx context.Context, orderID uuid.UUID) (bool, error) {
	n, err := r.q.RevokeEntitlement(ctx, orderID)
	if err != nil {
		return false, fmt.Errorf("pgAssetRepository.RevokeEntitlement: %w", err)
	}
	return n > 0, nil
}

func (r *pgAssetRepository) AuditDownload(ctx context.Context, assetID, accountID uuid.UUID, reason string, ip *netip.Addr) error {
	if err := r.q.InsertDownloadAudit(ctx, sqlcdb.InsertDownloadAuditParams{
		AssetID: assetID, AccountID: accountID, Reason: reason, Ip: ip}); err != nil {
		return fmt.Errorf("pgAssetRepository.AuditDownload: %w", err)
	}
	return nil
}

func (r *pgAssetRepository) UpsertTraffic(ctx context.Context, rows []DailyTraffic) error {
	err := r.inTx(ctx, func(q *sqlcdb.Queries) error {
		for _, t := range rows {
			if err := q.UpsertTrafficStats(ctx, sqlcdb.UpsertTrafficStatsParams{
				AssetID: t.AssetID, Day: t.Day, Views: i32(t.Views), UniqueViewers: i32(t.Unique),
				PreviewClicks: i32(t.PreviewClicks), BuyClicks: i32(t.BuyClicks)}); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return fmt.Errorf("pgAssetRepository.UpsertTraffic: %w", err)
	}
	return nil
}

func (r *pgAssetRepository) RefreshPopularity(ctx context.Context) ([]uuid.UUID, error) {
	ids, err := r.q.RefreshPopularity(ctx)
	if err != nil {
		return nil, fmt.Errorf("pgAssetRepository.RefreshPopularity: %w", err)
	}
	return ids, nil
}

func (r *pgAssetRepository) OwnerStats(ctx context.Context, ownerID uuid.UUID, from, to time.Time, assetID *uuid.UUID) ([]entity.DailyStats, error) {
	rows, err := r.q.ListOwnerStats(ctx, sqlcdb.ListOwnerStatsParams{OwnerID: ownerID, FromDay: from, ToDay: to, AssetID: assetID})
	if err != nil {
		return nil, fmt.Errorf("pgAssetRepository.OwnerStats: %w", err)
	}
	out := make([]entity.DailyStats, len(rows))
	for i, s := range rows {
		out[i] = entity.DailyStats{AssetID: s.AssetID, Day: s.Day.Format(time.DateOnly), Views: int(s.Views),
			UniqueViewers: int(s.UniqueViewers), PreviewClicks: int(s.PreviewClicks), BuyClicks: int(s.BuyClicks),
			Sales: int(s.Sales), RevenueVND: s.RevenueVnd, RevenueWei: s.RevenueWei}
	}
	return out, nil
}

func (r *pgAssetRepository) ListHold(ctx context.Context, limit int32) ([]*entity.Asset, error) {
	rows, err := r.q.ListHoldAssets(ctx, limit)
	return toEntities(rows, err, "ListHold")
}
