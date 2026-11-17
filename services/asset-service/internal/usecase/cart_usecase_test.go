package usecase

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/repository"
)

// fakeCart mirrors the Postgres cart: one row per (buyer, asset), a limit.
type fakeCart struct {
	rows      map[uuid.UUID][]repository.CartRow
	lastLimit int
	addErr    error
}

func newFakeCart() *fakeCart { return &fakeCart{rows: map[uuid.UUID][]repository.CartRow{}} }

func (f *fakeCart) ListCart(_ context.Context, buyer uuid.UUID) ([]repository.CartRow, error) {
	return f.rows[buyer], nil
}

func (f *fakeCart) AddToCart(_ context.Context, buyer, asset uuid.UUID, license string, limit int) (bool, error) {
	f.lastLimit = limit
	if f.addErr != nil {
		return false, f.addErr
	}
	for i, r := range f.rows[buyer] {
		if r.Asset.ID == asset {
			if r.License == license {
				return false, nil
			}
			f.rows[buyer][i].License = license
			return true, nil
		}
	}
	f.rows[buyer] = append(f.rows[buyer], repository.CartRow{Asset: &entity.Asset{ID: asset}, License: license, AddedAt: time.Now()})
	return true, nil
}

func (f *fakeCart) RemoveFromCart(_ context.Context, buyer, asset uuid.UUID) error {
	kept := f.rows[buyer][:0]
	for _, r := range f.rows[buyer] {
		if r.Asset.ID != asset {
			kept = append(kept, r)
		}
	}
	f.rows[buyer] = kept
	return nil
}

func (f *fakeCart) ClearCart(_ context.Context, buyer uuid.UUID) error {
	delete(f.rows, buyer)
	return nil
}

func cartFixture(t *testing.T, sale string) (*CartUsecase, *fakeAssetRepo, *fakeCart, *entity.Asset) {
	t.Helper()
	repo, cart := newFakeAssetRepo(), newFakeCart()
	price, wei := int64(1500000), "1000"
	a := &entity.Asset{ID: uuid.New(), OwnerID: uuid.New(), Title: "Kit", SaleStatus: sale,
		License: entity.LicensePersonal, PriceVND: &price, PriceAVAXWei: &wei}
	if err := repo.Create(context.Background(), a, "seed"); err != nil {
		t.Fatal(err)
	}
	return NewCartUsecase(repo, cart), repo, cart, a
}

func TestCartUsecase_Add_Listed_Added(t *testing.T) {
	uc, _, cart, a := cartFixture(t, entity.SaleListed)
	added, err := uc.Add(context.Background(), uuid.New(), a.ID, "")
	if err != nil || !added {
		t.Fatalf("add: %v %v", added, err)
	}
	if cart.lastLimit != CartLimit || CartLimit != 50 {
		t.Fatalf("limit passed down: %d (CartLimit %d)", cart.lastLimit, CartLimit)
	}
}

func TestCartUsecase_Add_Twice_ReturnsFalseNoError(t *testing.T) {
	uc, _, _, a := cartFixture(t, entity.SaleListed)
	buyer := uuid.New()
	_, _ = uc.Add(context.Background(), buyer, a.ID, "")
	if added, err := uc.Add(context.Background(), buyer, a.ID, ""); err != nil || added {
		t.Fatalf("second add: %v %v", added, err)
	}
}

func TestCartUsecase_Add_Unknown_ReturnsNotFound(t *testing.T) {
	uc, _, _, _ := cartFixture(t, entity.SaleListed)
	if _, err := uc.Add(context.Background(), uuid.New(), uuid.New(), ""); !errors.Is(err, repository.ErrNotFound) {
		t.Fatalf("want ErrNotFound, got %v", err)
	}
}

func TestCartUsecase_Add_Unlisted_ReturnsNotForSale(t *testing.T) {
	uc, _, _, a := cartFixture(t, entity.SalePaused)
	if _, err := uc.Add(context.Background(), uuid.New(), a.ID, ""); !errors.Is(err, ErrNotForSale) {
		t.Fatalf("want ErrNotForSale, got %v", err)
	}
}

func TestCartUsecase_Add_OwnAsset_ReturnsOwnAsset(t *testing.T) {
	uc, _, _, a := cartFixture(t, entity.SaleListed)
	if _, err := uc.Add(context.Background(), a.OwnerID, a.ID, ""); !errors.Is(err, ErrOwnAsset) {
		t.Fatalf("want ErrOwnAsset, got %v", err)
	}
}

func TestCartUsecase_Add_Entitled_ReturnsAlreadyOwned(t *testing.T) {
	uc, repo, _, a := cartFixture(t, entity.SaleListed)
	buyer := uuid.New()
	repo.grants[uuid.New()] = repository.Grant{AssetID: a.ID, AccountID: buyer}
	if _, err := uc.Add(context.Background(), buyer, a.ID, ""); !errors.Is(err, ErrAlreadyOwned) {
		t.Fatalf("want ErrAlreadyOwned, got %v", err)
	}
}

func TestCartUsecase_Add_AfterRefund_Added(t *testing.T) {
	uc, repo, _, a := cartFixture(t, entity.SaleListed)
	buyer, order := uuid.New(), uuid.New()
	repo.grants[order] = repository.Grant{AssetID: a.ID, AccountID: buyer}
	repo.revoked = map[uuid.UUID]bool{order: true}
	if added, err := uc.Add(context.Background(), buyer, a.ID, ""); err != nil || !added {
		t.Fatalf("refunded buyer may add again: %v %v", added, err)
	}
}

func TestCartUsecase_Add_Full_ReturnsCartFull(t *testing.T) {
	uc, _, cart, a := cartFixture(t, entity.SaleListed)
	cart.addErr = repository.ErrCartFull
	if _, err := uc.Add(context.Background(), uuid.New(), a.ID, ""); !errors.Is(err, repository.ErrCartFull) {
		t.Fatalf("want ErrCartFull, got %v", err)
	}
}

func TestCartUsecase_List_Reasons(t *testing.T) {
	uc, _, cart, _ := cartFixture(t, entity.SaleListed)
	buyer := uuid.New()
	now := time.Now()
	price, wei := int64(900000), "1000"
	cover, pending := uuid.New(), uuid.New()
	asset := func(sale string, deleted bool) *entity.Asset {
		a := &entity.Asset{ID: uuid.New(), OwnerID: uuid.New(), Title: "t", Category: "ui-kit", AssetType: "template_web",
			SaleStatus: sale, License: entity.LicensePersonal, PriceVND: &price, PriceAVAXWei: &wei}
		if deleted {
			a.DeletedAt = &now
		}
		return a
	}
	listed := asset(entity.SaleListed, false)
	listed.Images = []entity.AssetImage{{ID: pending, Status: "pending"}, {ID: cover, Status: entity.ImageApproved}}
	p := entity.LicensePersonal
	cart.rows[buyer] = []repository.CartRow{
		{Asset: asset(entity.SaleListed, true), Owned: true, License: p}, // DELETED wins over OWNED
		{Asset: asset(entity.SaleListed, false), Owned: true, Frozen: true, License: p},
		{Asset: asset(entity.SalePaused, false), Frozen: true, License: p},
		{Asset: asset(entity.SalePaused, false), License: p},
		{Asset: listed, AddedAt: now, License: p},
	}
	items, err := uc.List(context.Background(), buyer)
	if err != nil || len(items) != 5 {
		t.Fatalf("list: %v %+v", err, items)
	}
	for i, want := range []string{"DELETED", "OWNED", "FROZEN", "UNLISTED"} {
		if items[i].Available || items[i].UnavailableReason == nil || *items[i].UnavailableReason != want {
			t.Fatalf("item %d: want %s, got %+v", i, want, items[i])
		}
	}
	got := items[4]
	if !got.Available || got.UnavailableReason != nil || got.AssetID != listed.ID || got.SellerID != listed.OwnerID ||
		got.PriceVND == nil || *got.PriceVND != price || got.Category != "ui-kit" || got.AssetType != "template_web" ||
		!got.AddedAt.Equal(now) {
		t.Fatalf("available item: %+v", got)
	}
	if got.CoverImageID == nil || *got.CoverImageID != cover {
		t.Fatalf("cover = first approved image, got %v", got.CoverImageID)
	}
	if items[0].CoverImageID != nil {
		t.Fatalf("no images, no cover: %v", items[0].CoverImageID)
	}
}

func TestCartUsecase_List_Empty_ReturnsEmptySlice(t *testing.T) {
	uc, _, _, _ := cartFixture(t, entity.SaleListed)
	items, err := uc.List(context.Background(), uuid.New())
	if err != nil || items == nil || len(items) != 0 {
		t.Fatalf("want empty non-nil slice: %v %#v", err, items)
	}
}

func TestCartUsecase_RemoveAndClear(t *testing.T) {
	uc, _, cart, a := cartFixture(t, entity.SaleListed)
	buyer := uuid.New()
	_, _ = uc.Add(context.Background(), buyer, a.ID, "")
	if err := uc.Remove(context.Background(), buyer, a.ID); err != nil || len(cart.rows[buyer]) != 0 {
		t.Fatalf("remove: %v %+v", err, cart.rows[buyer])
	}
	_, _ = uc.Add(context.Background(), buyer, a.ID, "")
	if err := uc.Clear(context.Background(), buyer); err != nil || len(cart.rows[buyer]) != 0 {
		t.Fatalf("clear: %v", err)
	}
}

func licensedCartFixture(t *testing.T) (*CartUsecase, *fakeCart, *entity.Asset) {
	t.Helper()
	uc, repo, cart, a := cartFixture(t, entity.SaleListed)
	repo.byID[a.ID].Licenses = []entity.AssetLicense{
		{Tier: entity.LicensePersonal, PriceVND: 250_000, PriceAVAXWei: "1"},
		{Tier: entity.LicenseCommercial, PriceVND: 625_000, PriceAVAXWei: "2"},
	}
	return uc, cart, repo.byID[a.ID]
}

func TestCartUsecase_Add_PickedLicense_StoredAndSwitchable(t *testing.T) {
	uc, cart, a := licensedCartFixture(t)
	buyer := uuid.New()
	if added, err := uc.Add(context.Background(), buyer, a.ID, entity.LicenseCommercial); err != nil || !added {
		t.Fatalf("add commercial: %v %v", added, err)
	}
	if added, _ := uc.Add(context.Background(), buyer, a.ID, entity.LicenseCommercial); added {
		t.Fatal("same license again is a no-op")
	}
	if added, err := uc.Add(context.Background(), buyer, a.ID, entity.LicensePersonal); err != nil || !added {
		t.Fatalf("switching license changes the line: %v %v", added, err)
	}
	if rows := cart.rows[buyer]; len(rows) != 1 || rows[0].License != entity.LicensePersonal {
		t.Fatalf("one line per asset, last license wins: %+v", rows)
	}
}

func TestCartUsecase_Add_NoLicense_DefaultsToAssetLicense(t *testing.T) {
	uc, cart, a := licensedCartFixture(t)
	buyer := uuid.New()
	if _, err := uc.Add(context.Background(), buyer, a.ID, ""); err != nil {
		t.Fatal(err)
	}
	if got := cart.rows[buyer][0].License; got != a.License {
		t.Fatalf("default = assets.license (%s), got %s", a.License, got)
	}
}

func TestCartUsecase_Add_LicenseNotOffered_ValidationError(t *testing.T) {
	uc, _, a := licensedCartFixture(t)
	for _, l := range []string{entity.LicenseExtended, "free"} {
		var ve *ValidationError
		if _, err := uc.Add(context.Background(), uuid.New(), a.ID, l); !errors.As(err, &ve) || ve.Field != "license" {
			t.Fatalf("%s: want ValidationError on license, got %v", l, err)
		}
	}
}

func TestCartUsecase_List_PriceOfPickedLicense_UnavailableWhenDropped(t *testing.T) {
	uc, cart, a := licensedCartFixture(t)
	buyer := uuid.New()
	cart.rows[buyer] = []repository.CartRow{
		{Asset: a, License: entity.LicenseCommercial},
		{Asset: a, License: entity.LicenseExtended},
	}
	items, err := uc.List(context.Background(), buyer)
	if err != nil || len(items) != 2 {
		t.Fatalf("list: %v %+v", err, items)
	}
	if !items[0].Available || items[0].License != "commercial" || items[0].PriceVND == nil || *items[0].PriceVND != 625_000 {
		t.Fatalf("commercial line priced as commercial: %+v", items[0])
	}
	if items[1].Available || *items[1].UnavailableReason != entity.CartLicenseUnavailable || items[1].PriceVND != nil {
		t.Fatalf("dropped license: unavailable, no price: %+v", items[1])
	}
}
