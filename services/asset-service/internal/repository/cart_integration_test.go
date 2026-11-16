package repository

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
)

// listedAsset creates a REGISTERED asset on sale.
func listedAsset(t *testing.T, pool *pgxpool.Pool, repo AssetRepository) *entity.Asset {
	t.Helper()
	ctx := context.Background()
	a := newAsset(entity.StatusRegistered)
	if err := repo.Create(ctx, a, "seed"); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `UPDATE assets SET sale_status='LISTED', price_vnd=1000, price_avax_wei=1 WHERE id=$1`, a.ID); err != nil {
		t.Fatal(err)
	}
	return a
}

func TestRepository_AddToCart_IdempotentAndLimited(t *testing.T) {
	pool := testPool(t)
	repo := NewAssetRepository(pool)
	ctx := context.Background()
	buyer := uuid.New()
	a, b := listedAsset(t, pool, repo), listedAsset(t, pool, repo)

	if added, err := cartOf(repo).AddToCart(ctx, buyer, a.ID, "personal", 1); err != nil || !added {
		t.Fatalf("first add: %v %v", added, err)
	}
	if added, err := cartOf(repo).AddToCart(ctx, buyer, a.ID, "personal", 1); err != nil || added {
		t.Fatalf("second add of the same asset must be a no-op: %v %v", added, err)
	}
	if _, err := cartOf(repo).AddToCart(ctx, buyer, b.ID, "personal", 1); !errors.Is(err, ErrCartFull) {
		t.Fatalf("want ErrCartFull, got %v", err)
	}
	rows, err := cartOf(repo).ListCart(ctx, buyer)
	if err != nil || len(rows) != 1 || rows[0].Asset.ID != a.ID {
		t.Fatalf("list: %v %+v", err, rows)
	}
}

func TestRepository_ListCart_KeepsDeletedAndFrozenRows(t *testing.T) {
	pool := testPool(t)
	repo := NewAssetRepository(pool)
	ctx := context.Background()
	buyer := uuid.New()
	removed, frozen := listedAsset(t, pool, repo), listedAsset(t, pool, repo)
	for _, id := range []uuid.UUID{removed.ID, frozen.ID} {
		if _, err := cartOf(repo).AddToCart(ctx, buyer, id, "personal", 50); err != nil {
			t.Fatal(err)
		}
		time.Sleep(5 * time.Millisecond) // distinct added_at for the order check
	}
	ev := func(k string) OutboxEvent {
		return OutboxEvent{Exchange: ExchangePlatformEvents, RoutingKey: "asset.delisted", Payload: map[string]string{"k": k + uuid.NewString()}}
	}
	if ok, err := repo.Freeze(ctx, frozen.ID, uuid.New(), ev("f")); err != nil || !ok {
		t.Fatalf("freeze: %v %v", ok, err)
	}
	if ok, err := repo.RemoveForViolation(ctx, removed.ID, ev("r")); err != nil || !ok {
		t.Fatalf("remove: %v %v", ok, err)
	}

	rows, err := cartOf(repo).ListCart(ctx, buyer)
	if err != nil || len(rows) != 2 {
		t.Fatalf("list: %v %+v", err, rows)
	}
	if rows[0].Asset.ID != frozen.ID || !rows[0].Frozen || rows[0].Asset.DeletedAt != nil {
		t.Fatalf("newest first, frozen: %+v", rows[0])
	}
	if rows[1].Asset.ID != removed.ID || rows[1].Asset.DeletedAt == nil {
		t.Fatalf("soft-deleted row kept: %+v", rows[1])
	}
}

func TestRepository_GrantEntitlement_RemovesFromCart(t *testing.T) {
	pool := testPool(t)
	repo := NewAssetRepository(pool)
	ctx := context.Background()
	buyer := uuid.New()
	a := listedAsset(t, pool, repo)
	if _, err := cartOf(repo).AddToCart(ctx, buyer, a.ID, "personal", 50); err != nil {
		t.Fatal(err)
	}
	order := uuid.New()
	if ok, err := repo.GrantEntitlement(ctx, Grant{AssetID: a.ID, AccountID: buyer, OrderID: order, AssetVersion: 1,
		PaidAt: time.Now(), RevenueVND: 1000, RevenueWei: "0"}); err != nil || !ok {
		t.Fatalf("grant: %v %v", ok, err)
	}
	if rows, err := cartOf(repo).ListCart(ctx, buyer); err != nil || len(rows) != 0 {
		t.Fatalf("paid asset must leave the cart: %v %+v", err, rows)
	}
	// A refund does not put it back.
	if _, err := repo.RevokeEntitlement(ctx, order); err != nil {
		t.Fatal(err)
	}
	if rows, _ := cartOf(repo).ListCart(ctx, buyer); len(rows) != 0 {
		t.Fatalf("refund must not refill the cart: %+v", rows)
	}
}

func TestRepository_ListCart_OwnedFlag(t *testing.T) {
	pool := testPool(t)
	repo := NewAssetRepository(pool)
	ctx := context.Background()
	buyer := uuid.New()
	a := listedAsset(t, pool, repo)
	// Bought elsewhere first (another order), then added: the row says owned.
	if _, err := pool.Exec(ctx, `INSERT INTO entitlements (asset_id, account_id, order_id, asset_version) VALUES ($1,$2,$3,1)`,
		a.ID, buyer, uuid.New()); err != nil {
		t.Fatal(err)
	}
	if _, err := cartOf(repo).AddToCart(ctx, buyer, a.ID, "personal", 50); err != nil {
		t.Fatal(err)
	}
	rows, err := cartOf(repo).ListCart(ctx, buyer)
	if err != nil || len(rows) != 1 || !rows[0].Owned {
		t.Fatalf("owned: %v %+v", err, rows)
	}
}

func TestRepository_RemoveAndClearCart(t *testing.T) {
	pool := testPool(t)
	repo := NewAssetRepository(pool)
	ctx := context.Background()
	buyer, other := uuid.New(), uuid.New()
	a, b := listedAsset(t, pool, repo), listedAsset(t, pool, repo)
	for _, id := range []uuid.UUID{a.ID, b.ID} {
		if _, err := cartOf(repo).AddToCart(ctx, buyer, id, "personal", 50); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := cartOf(repo).AddToCart(ctx, other, a.ID, "personal", 50); err != nil {
		t.Fatal(err)
	}
	if err := cartOf(repo).RemoveFromCart(ctx, buyer, a.ID); err != nil {
		t.Fatal(err)
	}
	if err := cartOf(repo).RemoveFromCart(ctx, buyer, uuid.New()); err != nil { // absent: no error
		t.Fatal(err)
	}
	if rows, _ := cartOf(repo).ListCart(ctx, buyer); len(rows) != 1 || rows[0].Asset.ID != b.ID {
		t.Fatalf("after remove: %+v", rows)
	}
	if err := cartOf(repo).ClearCart(ctx, buyer); err != nil {
		t.Fatal(err)
	}
	if rows, _ := cartOf(repo).ListCart(ctx, buyer); len(rows) != 0 {
		t.Fatalf("after clear: %+v", rows)
	}
	if rows, _ := cartOf(repo).ListCart(ctx, other); len(rows) != 1 {
		t.Fatalf("another buyer's cart untouched: %+v", rows)
	}
}

func cartOf(repo AssetRepository) CartRepository { return repo.(CartRepository) }
