package repository

import (
	"context"
	"testing"
	"time"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
)

// ADR-054: a real listing has no AVAX price, and removing it clears the old one.
func TestRepository_LicensesWithoutAvax_ListedAndCleared(t *testing.T) {
	pool := testPool(t)
	repo := NewAssetRepository(pool)
	ctx := context.Background()
	a := newAsset(entity.StatusRegistered)
	if err := repo.Create(ctx, a, "seed"); err != nil {
		t.Fatal(err)
	}
	cur, _ := repo.GetByID(ctx, a.ID)
	at := time.Now().UTC()
	err := repo.UpdateMetadata(ctx, a.ID, a.OwnerID, cur.UpdatedAt, MetadataPatch{
		Licenses:     []entity.AssetLicense{{Tier: "personal", PriceVND: 250000, PriceAVAXWei: "9000", WarrantyAt: &at}},
		PriceVND:     pi64(250000),
		PriceAVAXWei: pstr("9000"), License: pstr("personal")})
	if err != nil {
		t.Fatal(err)
	}
	cur, _ = repo.GetByID(ctx, a.ID)
	err = repo.UpdateMetadata(ctx, a.ID, a.OwnerID, cur.UpdatedAt, MetadataPatch{
		Licenses:     []entity.AssetLicense{{Tier: "personal", PriceVND: 250000, WarrantyAt: &at}},
		PriceVND:     pi64(250000),
		PriceAVAXWei: pstr(""), License: pstr("personal")})
	if err != nil {
		t.Fatal(err)
	}
	got, _ := repo.GetByID(ctx, a.ID)
	if got.PriceAVAXWei != nil || len(got.Licenses) != 1 || got.Licenses[0].PriceAVAXWei != "" {
		t.Fatalf("testnet price stays cleared: %+v", got)
	}
	if _, err := pool.Exec(ctx, `UPDATE assets SET sale_status = 'LISTED', listed_at = NOW() WHERE id = $1`, a.ID); err != nil {
		t.Fatalf("a VND-only asset can be listed: %v", err)
	}
}
