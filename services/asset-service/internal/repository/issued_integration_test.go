package repository

import (
	"context"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
)

// codeFor makes a test code that satisfies the column CHECK (the checksum
// is the usecase's business, not the table's).
func codeFor(n int) string {
	const digits = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"
	b := []byte("0000")
	for i := 3; i >= 0; i-- {
		b[i], n = digits[n%32], n/32
	}
	return "PRV-" + string(b) + "-TEST-0"
}

func grantWith(t *testing.T, repo AssetRepository, a *entity.Asset, buyer uuid.UUID, l *entity.IssuedLicense, delisted *OutboxEvent) uuid.UUID {
	t.Helper()
	order := uuid.New()
	if l != nil {
		l.SellerID, l.AssetVersion = a.OwnerID, 1
	}
	ok, err := repo.GrantEntitlement(context.Background(), Grant{AssetID: a.ID, AccountID: buyer, OrderID: order,
		AssetVersion: 1, PaidAt: time.Now(), RevenueWei: "0", License: l, Delisted: delisted})
	if err != nil || !ok {
		t.Fatalf("grant: %v %v", ok, err)
	}
	return order
}

var codeSeq = int(time.Now().UnixNano() % 1_000_000)

func nextCode() string {
	codeSeq++
	return codeFor(codeSeq)
}

func TestRepository_IssuedLicense_GrantListGetRevoke(t *testing.T) {
	pool := testPool(t)
	repo := NewAssetRepository(pool)
	ctx := context.Background()
	a := listedAsset(t, pool, repo)
	buyer := uuid.New()
	project, terms, at := "Shop A", "2026-11", time.Now().UTC().Truncate(time.Microsecond)
	l := &entity.IssuedLicense{Code: nextCode(), Tier: "commercial", ProjectName: &project, AttributionRequired: true,
		TermsVersion: &terms, TermsAcceptedAt: &at, ContentHash: "abc"}
	order := grantWith(t, repo, a, buyer, l, nil)

	got, err := repo.GetIssuedLicense(ctx, l.Code)
	if err != nil || got.OrderID != order || got.BuyerID != buyer || got.Tier != "commercial" || *got.ProjectName != "Shop A" ||
		!got.AttributionRequired || !got.TermsAcceptedAt.Equal(at) || got.AssetTitle != "it" || got.RevokedAt != nil {
		t.Fatalf("get: %v %+v", err, got)
	}
	mine, _ := repo.ListIssuedLicenses(ctx, buyer, false)
	sold, _ := repo.ListIssuedLicenses(ctx, a.OwnerID, true)
	if len(mine) != 1 || len(sold) != 1 || mine[0].Code != l.Code {
		t.Fatalf("buyer and seller lists: %+v %+v", mine, sold)
	}
	if owns, _ := repo.OwnsLicense(ctx, a.ID, buyer, "commercial"); !owns {
		t.Fatal("owns commercial")
	}
	if owns, _ := repo.OwnsLicense(ctx, a.ID, buyer, "personal"); owns {
		t.Fatal("does not own personal")
	}
	if revoked, err := repo.RevokeEntitlement(ctx, order); err != nil || !revoked {
		t.Fatalf("revoke: %v %v", revoked, err)
	}
	if got, _ = repo.GetIssuedLicense(ctx, l.Code); got.RevokedAt == nil {
		t.Fatal("license revoked with the entitlement")
	}
	if owns, _ := repo.OwnsLicense(ctx, a.ID, buyer, "commercial"); owns {
		t.Fatal("a refunded license is not owned")
	}
	if _, err := repo.GetIssuedLicense(ctx, nextCode()); err == nil {
		t.Fatal("unknown code: ErrNotFound")
	}
}

func TestRepository_ExclusiveGrant_PausesSnapshotsPriorAndBlocksRelist(t *testing.T) {
	pool := testPool(t)
	repo := NewAssetRepository(pool)
	ctx := context.Background()
	a := listedAsset(t, pool, repo)
	if _, err := pool.Exec(ctx, `UPDATE assets SET license = 'personal' WHERE id = $1`, a.ID); err != nil {
		t.Fatal(err)
	}
	grantWith(t, repo, a, uuid.New(), nil, nil) // legacy entitlement, no license row
	grantWith(t, repo, a, uuid.New(), &entity.IssuedLicense{Code: nextCode(), Tier: "personal"}, nil)
	two := 2
	grantWith(t, repo, a, uuid.New(), &entity.IssuedLicense{Code: nextCode(), Tier: "extended", Slots: &two}, nil)
	if s, _ := repo.IssuedSummary(ctx, a.ID); s.ExtendedSold != 1 || s.MinSlots != 2 || s.ExclusiveSold {
		t.Fatalf("summary before: %+v", s)
	}

	one, declared := 1, "none"
	key := "lic-" + uuid.NewString()
	ev := OutboxEvent{Exchange: ExchangePlatformEvents, RoutingKey: "asset.delisted", Payload: map[string]any{"k": key}}
	excl := &entity.IssuedLicense{Code: nextCode(), Tier: "extended", Slots: &one, Exclusive: true, PriorDeclared: &declared}
	grantWith(t, repo, a, uuid.New(), excl, &ev)

	got, _ := repo.GetIssuedLicense(ctx, excl.Code)
	if !got.Exclusive || got.PriorOnProva["legacy"] != 1 || got.PriorOnProva["personal"] != 1 ||
		got.PriorOnProva["extended"] != 1 || got.PriorOnProva["commercial"] != 0 || *got.PriorDeclared != "none" {
		t.Fatalf("prior-on-Prova snapshot: %+v", got)
	}
	cur, _ := repo.GetByID(ctx, a.ID)
	if cur.SaleStatus != entity.SalePaused || pendingOutbox(t, pool, key) != 1 {
		t.Fatalf("paused + asset.delisted: %s %d", cur.SaleStatus, pendingOutbox(t, pool, key))
	}
	if s, _ := repo.IssuedSummary(ctx, a.ID); !s.ExclusiveSold {
		t.Fatal("summary: exclusive sold")
	}
	if err := repo.SetSaleStatus(ctx, a.ID, a.OwnerID, entity.SalePaused, entity.SaleListed); err == nil {
		t.Fatal("the database refuses to relist an asset sold exclusively")
	}
	if _, err := pool.Exec(ctx, `INSERT INTO issued_licenses (code, order_id, asset_id, asset_version, buyer_id, seller_id,
		tier, slots) VALUES ($1, $2, $3, 1, $4, $4, 'extended', 1)`, nextCode(), uuid.New(), a.ID, uuid.New()); err == nil {
		t.Fatal("an exclusive row without its prior snapshot is refused")
	}
}

func TestRepository_ListCart_OwnedOnlyForSameNonCommercialLicense(t *testing.T) {
	pool := testPool(t)
	repo := NewAssetRepository(pool)
	ctx := context.Background()
	a := listedAsset(t, pool, repo)
	buyer := uuid.New()
	grantWith(t, repo, a, buyer, &entity.IssuedLicense{Code: nextCode(), Tier: "commercial"}, nil)
	cart := cartOf(repo)
	if _, err := cart.AddToCart(ctx, buyer, a.ID, "commercial", 50); err != nil {
		t.Fatal(err)
	}
	rows, _ := cart.ListCart(ctx, buyer)
	if len(rows) != 1 || rows[0].Owned {
		t.Fatalf("Commercial again is buyable: %+v", rows)
	}
	b := listedAsset(t, pool, repo)
	grantWith(t, repo, b, buyer, &entity.IssuedLicense{Code: nextCode(), Tier: "personal"}, nil)
	if _, err := cart.AddToCart(ctx, buyer, b.ID, "personal", 50); err != nil {
		t.Fatal(err)
	}
	rows, _ = cart.ListCart(ctx, buyer)
	for _, r := range rows {
		if r.Asset.ID == b.ID && !r.Owned {
			t.Fatal("the same Personal license is owned")
		}
	}
}
