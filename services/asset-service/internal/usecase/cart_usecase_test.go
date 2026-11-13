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

func (f *fakeCart) AddToCart(_ context.Context, buyer, asset uuid.UUID, limit int) (bool, error) {
	f.lastLimit = limit
	if f.addErr != nil {
		return false, f.addErr
	}
	for _, r := range f.rows[buyer] {
		if r.Asset.ID == asset {
			return false, nil
		}
	}
	f.rows[buyer] = append(f.rows[buyer], repository.CartRow{Asset: &entity.Asset{ID: asset}, AddedAt: time.Now()})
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
	price := int64(1500000)
	a := &entity.Asset{ID: uuid.New(), OwnerID: uuid.New(), Title: "Kit", SaleStatus: sale, PriceVND: &price}
	if err := repo.Create(context.Background(), a, "seed"); err != nil {
		t.Fatal(err)
	}
	return NewCartUsecase(repo, cart), repo, cart, a
}

func TestCartUsecase_Add_Listed_Added(t *testing.T) {
	uc, _, cart, a := cartFixture(t, entity.SaleListed)
	added, err := uc.Add(context.Background(), uuid.New(), a.ID)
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
	_, _ = uc.Add(context.Background(), buyer, a.ID)
	if added, err := uc.Add(context.Background(), buyer, a.ID); err != nil || added {
		t.Fatalf("second add: %v %v", added, err)
	}
}

func TestCartUsecase_Add_Unknown_ReturnsNotFound(t *testing.T) {
	uc, _, _, _ := cartFixture(t, entity.SaleListed)
	if _, err := uc.Add(context.Background(), uuid.New(), uuid.New()); !errors.Is(err, repository.ErrNotFound) {
		t.Fatalf("want ErrNotFound, got %v", err)
	}
}

func TestCartUsecase_Add_Unlisted_ReturnsNotForSale(t *testing.T) {
	uc, _, _, a := cartFixture(t, entity.SalePaused)
	if _, err := uc.Add(context.Background(), uuid.New(), a.ID); !errors.Is(err, ErrNotForSale) {
		t.Fatalf("want ErrNotForSale, got %v", err)
	}
}

func TestCartUsecase_Add_OwnAsset_ReturnsOwnAsset(t *testing.T) {
	uc, _, _, a := cartFixture(t, entity.SaleListed)
	if _, err := uc.Add(context.Background(), a.OwnerID, a.ID); !errors.Is(err, ErrOwnAsset) {
		t.Fatalf("want ErrOwnAsset, got %v", err)
	}
}

func TestCartUsecase_Add_Entitled_ReturnsAlreadyOwned(t *testing.T) {
	uc, repo, _, a := cartFixture(t, entity.SaleListed)
	buyer := uuid.New()
	repo.grants[uuid.New()] = repository.Grant{AssetID: a.ID, AccountID: buyer}
	if _, err := uc.Add(context.Background(), buyer, a.ID); !errors.Is(err, ErrAlreadyOwned) {
		t.Fatalf("want ErrAlreadyOwned, got %v", err)
	}
}

func TestCartUsecase_Add_AfterRefund_Added(t *testing.T) {
	uc, repo, _, a := cartFixture(t, entity.SaleListed)
	buyer, order := uuid.New(), uuid.New()
	repo.grants[order] = repository.Grant{AssetID: a.ID, AccountID: buyer}
	repo.revoked = map[uuid.UUID]bool{order: true}
	if added, err := uc.Add(context.Background(), buyer, a.ID); err != nil || !added {
		t.Fatalf("refunded buyer may add again: %v %v", added, err)
	}
}

func TestCartUsecase_Add_Full_ReturnsCartFull(t *testing.T) {
	uc, _, cart, a := cartFixture(t, entity.SaleListed)
	cart.addErr = repository.ErrCartFull
	if _, err := uc.Add(context.Background(), uuid.New(), a.ID); !errors.Is(err, repository.ErrCartFull) {
		t.Fatalf("want ErrCartFull, got %v", err)
	}
}

func TestCartUsecase_List_Reasons(t *testing.T) {
	uc, _, cart, _ := cartFixture(t, entity.SaleListed)
	buyer := uuid.New()
	now := time.Now()
	price := int64(900000)
	cover, pending := uuid.New(), uuid.New()
	asset := func(sale string, deleted bool) *entity.Asset {
		a := &entity.Asset{ID: uuid.New(), OwnerID: uuid.New(), Title: "t", Category: "ui-kit", AssetType: "template_web",
			SaleStatus: sale, PriceVND: &price}
		if deleted {
			a.DeletedAt = &now
		}
		return a
	}
	listed := asset(entity.SaleListed, false)
	listed.Images = []entity.AssetImage{{ID: pending, Status: "pending"}, {ID: cover, Status: entity.ImageApproved}}
	cart.rows[buyer] = []repository.CartRow{
		{Asset: asset(entity.SaleListed, true), Owned: true}, // DELETED wins over OWNED
		{Asset: asset(entity.SaleListed, false), Owned: true, Frozen: true},
		{Asset: asset(entity.SalePaused, false), Frozen: true},
		{Asset: asset(entity.SalePaused, false)},
		{Asset: listed, AddedAt: now},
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
	_, _ = uc.Add(context.Background(), buyer, a.ID)
	if err := uc.Remove(context.Background(), buyer, a.ID); err != nil || len(cart.rows[buyer]) != 0 {
		t.Fatalf("remove: %v %+v", err, cart.rows[buyer])
	}
	_, _ = uc.Add(context.Background(), buyer, a.ID)
	if err := uc.Clear(context.Background(), buyer); err != nil || len(cart.rows[buyer]) != 0 {
		t.Fatalf("clear: %v", err)
	}
}
