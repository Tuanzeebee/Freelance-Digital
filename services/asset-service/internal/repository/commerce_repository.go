package repository

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/netip"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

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
	// License is granted with the entitlement (ADR-050 D5); nil = none.
	// Code, order, asset, buyer, seller, tier and terms are set by the caller;
	// PriorOnProva is filled here for an exclusive license.
	License *entity.IssuedLicense
	// Delisted is written when an exclusive license takes a LISTED asset off sale.
	Delisted *OutboxEvent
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
		if g.License != nil {
			if err := issueLicense(ctx, q, g); err != nil {
				return err
			}
		}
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
	var revoked bool
	err := r.inTx(ctx, func(q *sqlcdb.Queries) error {
		n, err := q.RevokeEntitlement(ctx, orderID)
		if err != nil {
			return err
		}
		revoked = n > 0
		return q.RevokeIssuedLicense(ctx, orderID) // ADR-050: the license ends with the right
	})
	if err != nil {
		return false, fmt.Errorf("pgAssetRepository.RevokeEntitlement: %w", err)
	}
	return revoked, nil
}

// issueLicense stores the order's license inside the grant transaction. An
// exclusive one snapshots the rights still active on the asset and takes
// the asset off sale (ADR-050 D3).
func issueLicense(ctx context.Context, q *sqlcdb.Queries, g Grant) error {
	l := g.License
	var prior []byte
	if l.Exclusive {
		counts, err := q.PriorOnProva(ctx, sqlcdb.PriorOnProvaParams{AssetID: g.AssetID, ExceptOrderID: g.OrderID})
		if err != nil {
			return fmt.Errorf("issueLicense: %w", err)
		}
		prior = counts
		if err := json.Unmarshal(counts, &l.PriorOnProva); err != nil {
			return fmt.Errorf("issueLicense: %w", err)
		}
	}
	var slots *int16
	if l.Slots != nil {
		v := int16(*l.Slots)
		slots = &v
	}
	_, err := q.InsertIssuedLicense(ctx, sqlcdb.InsertIssuedLicenseParams{
		Code: l.Code, OrderID: g.OrderID, AssetID: g.AssetID, AssetVersion: i32(l.AssetVersion), ContentHash: nz(l.ContentHash),
		BuyerID: g.AccountID, SellerID: l.SellerID, Tier: l.Tier, Slots: slots, ProjectName: l.ProjectName,
		AttributionRequired: l.AttributionRequired, TermsVersion: l.TermsVersion, TermsAcceptedAt: l.TermsAcceptedAt,
		PriorOnProva: prior, PriorDeclared: l.PriorDeclared, PriorNote: l.PriorNote,
	})
	if err != nil {
		return fmt.Errorf("issueLicense: %w", err)
	}
	if !l.Exclusive {
		return nil
	}
	paused, err := q.PauseIfListed(ctx, g.AssetID)
	if err != nil {
		return fmt.Errorf("issueLicense: %w", err)
	}
	if paused > 0 && g.Delisted != nil {
		return insertEvents(ctx, q, []OutboxEvent{*g.Delisted})
	}
	return nil
}

// IssuedSummary is what sold Extended licenses promise (ADR-050 D3).
type IssuedSummary struct {
	ExtendedSold  int
	MinSlots      int // fewest slots a buyer was told; 0 when none sold
	ExclusiveSold bool
}

func (r *pgAssetRepository) IssuedSummary(ctx context.Context, assetID uuid.UUID) (IssuedSummary, error) {
	row, err := r.q.IssuedSummary(ctx, assetID)
	if err != nil {
		return IssuedSummary{}, fmt.Errorf("pgAssetRepository.IssuedSummary: %w", err)
	}
	return IssuedSummary{ExtendedSold: int(row.ExtendedSold), MinSlots: int(row.MinSlots), ExclusiveSold: row.ExclusiveSold}, nil
}

func (r *pgAssetRepository) OwnsLicense(ctx context.Context, assetID, accountID uuid.UUID, tier string) (bool, error) {
	ok, err := r.q.OwnsLicense(ctx, sqlcdb.OwnsLicenseParams{AssetID: assetID, AccountID: accountID, Tier: tier})
	if err != nil {
		return false, fmt.Errorf("pgAssetRepository.OwnsLicense: %w", err)
	}
	return ok, nil
}

func (r *pgAssetRepository) ListIssuedLicenses(ctx context.Context, accountID uuid.UUID, asSeller bool) ([]entity.IssuedLicense, error) {
	rows, err := r.q.ListIssuedLicenses(ctx, sqlcdb.ListIssuedLicensesParams{AsSeller: asSeller, AccountID: accountID})
	if err != nil {
		return nil, fmt.Errorf("pgAssetRepository.ListIssuedLicenses: %w", err)
	}
	out := make([]entity.IssuedLicense, 0, len(rows))
	for _, row := range rows {
		l, err := toIssued(sqlcdb.GetIssuedLicenseRow(row))
		if err != nil {
			return nil, fmt.Errorf("pgAssetRepository.ListIssuedLicenses: %w", err)
		}
		out = append(out, l)
	}
	return out, nil
}

func (r *pgAssetRepository) GetIssuedLicense(ctx context.Context, code string) (*entity.IssuedLicense, error) {
	row, err := r.q.GetIssuedLicense(ctx, code)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, fmt.Errorf("pgAssetRepository.GetIssuedLicense: %w", ErrNotFound)
	}
	if err != nil {
		return nil, fmt.Errorf("pgAssetRepository.GetIssuedLicense: %w", err)
	}
	l, err := toIssued(row)
	if err != nil {
		return nil, fmt.Errorf("pgAssetRepository.GetIssuedLicense: %w", err)
	}
	return &l, nil
}

func toIssued(r sqlcdb.GetIssuedLicenseRow) (entity.IssuedLicense, error) {
	l := entity.IssuedLicense{Code: r.Code, OrderID: r.OrderID, AssetID: r.AssetID, AssetTitle: r.AssetTitle,
		AssetVersion: int(r.AssetVersion), ContentHash: str(r.ContentHash), OnchainAssetID: str(r.OnchainAssetID),
		TxHash: str(r.TxHash), BuyerID: r.BuyerID, SellerID: r.SellerID, Tier: r.Tier, ProjectName: r.ProjectName,
		AttributionRequired: r.AttributionRequired, TermsVersion: r.TermsVersion, TermsAcceptedAt: r.TermsAcceptedAt,
		PriorDeclared: r.PriorDeclared, PriorNote: r.PriorNote, IssuedAt: r.IssuedAt, RevokedAt: r.RevokedAt}
	if r.Slots != nil {
		n := int(*r.Slots)
		l.Slots, l.Exclusive = &n, n == 1
	}
	if len(r.PriorOnProva) > 0 {
		if err := json.Unmarshal(r.PriorOnProva, &l.PriorOnProva); err != nil {
			return l, err
		}
	}
	return l, nil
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
