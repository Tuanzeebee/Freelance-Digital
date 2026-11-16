package repository

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
)

func pint(v int) *int       { return &v }
func pstr(v string) *string { return &v }
func pi64(v int64) *int64   { return &v }

func TestRepository_UpdateMetadata_Licenses_RoundTripThroughView(t *testing.T) {
	pool := testPool(t)
	repo := NewAssetRepository(pool)
	ctx := context.Background()
	a := newAsset(entity.StatusRegistered)
	if err := repo.Create(ctx, a, "seed"); err != nil {
		t.Fatal(err)
	}
	cur, _ := repo.GetByID(ctx, a.ID)
	if cur.Licenses == nil || len(cur.Licenses) != 0 {
		t.Fatalf("no rows: empty, non-nil: %#v", cur.Licenses)
	}

	at := time.Date(2026, 11, 16, 2, 0, 0, 123456000, time.UTC)
	big := "12345678901234567890123456789"
	set := []entity.AssetLicense{
		{Tier: "personal", PriceVND: 250000, PriceAVAXWei: "9000", WarrantyAt: &at},
		{Tier: "commercial", PriceVND: 625000, PriceAVAXWei: "22000", AttributionRequired: true, WarrantyAt: &at},
		{Tier: "extended", PriceVND: 9000000, PriceAVAXWei: big, Slots: pint(1),
			PriorLicenses: pstr("some"), PriorLicensesNote: pstr("2 Personal trên chợ khác, còn hiệu lực"), WarrantyAt: &at},
	}
	err := repo.UpdateMetadata(ctx, a.ID, a.OwnerID, cur.UpdatedAt, MetadataPatch{
		Licenses: set, PriceVND: pi64(250000), PriceAVAXWei: pstr("9000"), License: pstr("personal")})
	if err != nil {
		t.Fatal(err)
	}
	got, _ := repo.GetByID(ctx, a.ID)
	if len(got.Licenses) != 3 || *got.PriceVND != 250000 || got.License != "personal" {
		t.Fatalf("rows + from price: %+v", got)
	}
	ext := got.Licenses[2]
	if got.Licenses[0].Tier != "personal" || ext.Tier != "extended" || ext.PriceAVAXWei != big || *ext.Slots != 1 ||
		*ext.PriorLicenses != "some" || *ext.PriorLicensesNote != "2 Personal trên chợ khác, còn hiệu lực" ||
		!ext.WarrantyAt.Equal(at) || !got.Licenses[1].AttributionRequired || got.Licenses[0].Slots != nil {
		t.Fatalf("view JSON round-trips every field, ordered by tier: %+v", got.Licenses)
	}

	// Replacing the set drops tiers that are not sent.
	err = repo.UpdateMetadata(ctx, a.ID, a.OwnerID, got.UpdatedAt, MetadataPatch{Licenses: set[:1]})
	if err != nil {
		t.Fatal(err)
	}
	if got, _ = repo.GetByID(ctx, a.ID); len(got.Licenses) != 1 {
		t.Fatalf("replaced, not merged: %+v", got.Licenses)
	}
}

func TestRepository_AssetLicenses_ConstraintsRejectInvalidRows(t *testing.T) {
	pool := testPool(t)
	repo := NewAssetRepository(pool)
	ctx := context.Background()
	a := newAsset(entity.StatusRegistered)
	if err := repo.Create(ctx, a, "seed"); err != nil {
		t.Fatal(err)
	}
	insert := `INSERT INTO asset_licenses (asset_id, tier, price_vnd, price_avax_wei, slots, attribution_required,
		prior_licenses, prior_licenses_note, warranty_at) VALUES ($1, $2, 1000, 1, $3, $4, $5, $6, NOW())`
	for name, row := range map[string][]any{
		"slots on personal":         {"personal", 2, false, nil, nil},
		"extended without slots":    {"extended", nil, false, nil, nil},
		"11 slots":                  {"extended", 11, false, nil, nil},
		"attribution on personal":   {"personal", nil, true, nil, nil},
		"exclusive no declaration":  {"extended", 1, false, nil, nil},
		"declaration on limited":    {"extended", 3, false, "none", nil},
		"some without note":         {"extended", 1, false, "some", nil},
		"some with empty note":      {"extended", 1, false, "some", ""},
		"none with note":            {"extended", 1, false, "none", "x"},
		"note without declaration":  {"personal", nil, false, nil, "x"},
		"note over 500 chars":       {"extended", 1, false, "some", strings.Repeat("a", 501)},
		"unknown declaration value": {"extended", 1, false, "maybe", nil},
	} {
		if _, err := pool.Exec(ctx, insert, append([]any{a.ID}, row...)...); err == nil {
			t.Fatalf("%s: the database must refuse the row", name)
		}
	}
	for name, row := range map[string][]any{
		"exclusive none": {"extended", 1, false, "none", nil},
		"commercial":     {"commercial", nil, true, nil, nil},
	} {
		if _, err := pool.Exec(ctx, insert, append([]any{a.ID}, row...)...); err != nil {
			t.Fatalf("%s: valid row refused: %v", name, err)
		}
	}
}

func TestRepository_AddToCart_LicenseStoredSwitchedEvenWhenFull(t *testing.T) {
	pool := testPool(t)
	repo := NewAssetRepository(pool)
	ctx := context.Background()
	a, b := listedAsset(t, pool, repo), listedAsset(t, pool, repo)
	buyer := uuid.New()
	cart := cartOf(repo)

	if added, err := cart.AddToCart(ctx, buyer, a.ID, "commercial", 1); err != nil || !added {
		t.Fatalf("add: %v %v", added, err)
	}
	if added, err := cart.AddToCart(ctx, buyer, a.ID, "commercial", 1); err != nil || added {
		t.Fatalf("same license: no-op, got %v %v", added, err)
	}
	// The cart is full (limit 1), yet the line already in it may change license.
	if added, err := cart.AddToCart(ctx, buyer, a.ID, "extended", 1); err != nil || !added {
		t.Fatalf("switch when full: %v %v", added, err)
	}
	if _, err := cart.AddToCart(ctx, buyer, b.ID, "personal", 1); !errors.Is(err, ErrCartFull) {
		t.Fatalf("a new line still respects the limit: %v", err)
	}
	rows, err := cart.ListCart(ctx, buyer)
	if err != nil || len(rows) != 1 || rows[0].License != "extended" {
		t.Fatalf("list carries the picked license: %v %+v", err, rows)
	}
	if _, err := pool.Exec(ctx, `INSERT INTO cart_items (buyer_id, asset_id, license) VALUES ($1, $2, 'free')`,
		uuid.New(), a.ID); err == nil {
		t.Fatal("cart_items.license is checked")
	}
}
