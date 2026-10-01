package usecase

import (
	"context"
	"encoding/json"
	"errors"
	"testing"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/queue"
)

func freezeEvent(asset, caseID uuid.UUID) []byte {
	b, _ := json.Marshal(map[string]any{"event_id": uuid.NewString(), "case_id": caseID, "asset_id": asset,
		"reason": "independent_reports"})
	return b
}

func listedAsset(t *testing.T, m *MarketUsecase, repo *fakeAssetRepo) *entity.Asset {
	t.Helper()
	a := registered(repo, uuid.New())
	a.PriceVND, a.PriceAVAXWei = ptr(int64(250000)), ptr("150000000000000000000000")
	if _, err := m.List(context.Background(), a.OwnerID, a.ID); err != nil {
		t.Fatal(err)
	}
	repo.outbox = nil
	return a
}

// ADR-006 Q8: a frozen asset leaves the marketplace (asset.delisted), the
// seller cannot relist it, and lifting the freeze puts it back.
func TestViolationFreeze_PausesBlocksAndRelists(t *testing.T) {
	m, repo, cache := marketFixture(t)
	ctx := context.Background()
	a := listedAsset(t, m, repo)
	caseID := uuid.New()
	ver := cache.ver
	if err := m.ApplyViolationFrozen(ctx, freezeEvent(a.ID, caseID)); err != nil {
		t.Fatal(err)
	}
	if repo.byID[a.ID].SaleStatus != entity.SalePaused || len(repo.outbox) != 1 ||
		repo.outbox[0].RoutingKey != TopicAssetDelisted || cache.ver == ver {
		t.Fatalf("freeze: %s %+v", repo.byID[a.ID].SaleStatus, repo.outbox)
	}
	if err := m.ApplyViolationFrozen(ctx, freezeEvent(a.ID, caseID)); err != nil || len(repo.outbox) != 1 {
		t.Fatalf("redelivery: %v %d", err, len(repo.outbox))
	}
	if _, err := m.List(ctx, a.OwnerID, a.ID); !errors.Is(err, ErrFrozen) {
		t.Fatalf("seller relisting a frozen asset: %v", err)
	}
	if err := m.ApplyViolationUnfrozen(ctx, freezeEvent(a.ID, uuid.New())); err != nil || repo.byID[a.ID].SaleStatus != entity.SalePaused {
		t.Fatalf("another case cannot lift the freeze: %v", err)
	}
	if err := m.ApplyViolationUnfrozen(ctx, freezeEvent(a.ID, caseID)); err != nil {
		t.Fatal(err)
	}
	if repo.byID[a.ID].SaleStatus != entity.SaleListed || repo.outbox[1].RoutingKey != TopicAssetListed {
		t.Fatalf("unfreeze: %s %+v", repo.byID[a.ID].SaleStatus, repo.outbox)
	}
	if err := m.ApplyViolationUnfrozen(ctx, freezeEvent(a.ID, caseID)); err != nil || len(repo.outbox) != 2 {
		t.Fatalf("second unfreeze is a no-op: %v", err)
	}
}

// An asset the seller had paused before the freeze stays paused after it.
func TestViolationFreeze_SellerPausedStaysPaused(t *testing.T) {
	m, repo, _ := marketFixture(t)
	ctx := context.Background()
	a := listedAsset(t, m, repo)
	if _, err := m.Unlist(ctx, a.OwnerID, a.ID); err != nil {
		t.Fatal(err)
	}
	repo.outbox = nil
	caseID := uuid.New()
	if err := m.ApplyViolationFrozen(ctx, freezeEvent(a.ID, caseID)); err != nil || len(repo.outbox) != 0 {
		t.Fatalf("freeze of a paused asset publishes nothing: %v %+v", err, repo.outbox)
	}
	if err := m.ApplyViolationUnfrozen(ctx, freezeEvent(a.ID, caseID)); err != nil ||
		repo.byID[a.ID].SaleStatus != entity.SalePaused || len(repo.outbox) != 0 {
		t.Fatalf("stays paused: %v %s", err, repo.byID[a.ID].SaleStatus)
	}
	if _, err := m.List(ctx, a.OwnerID, a.ID); err != nil {
		t.Fatalf("after the freeze the seller may list again: %v", err)
	}
}

func TestViolationFreeze_BadEvents_Permanent(t *testing.T) {
	m, _, _ := marketFixture(t)
	for name, p := range map[string][]byte{
		"json":    []byte(`{`),
		"ids":     []byte(`{"case_id":"x","asset_id":"y"}`),
		"unknown": freezeEvent(uuid.New(), uuid.New()),
	} {
		if err := m.ApplyViolationFrozen(context.Background(), p); !errors.Is(err, queue.ErrPermanent) {
			t.Errorf("frozen %s: %v", name, err)
		}
		if err := m.ApplyViolationUnfrozen(context.Background(), p); !errors.Is(err, queue.ErrPermanent) {
			t.Errorf("unfrozen %s: %v", name, err)
		}
	}
}

// spec test 21 (asset side): enforcement removes the asset for good — off
// the marketplace, freeze dropped, a redelivery is a no-op.
func TestViolationEnforced_RemovesAssetOnce(t *testing.T) {
	m, repo, cache := marketFixture(t)
	ctx := context.Background()
	a := listedAsset(t, m, repo)
	frozen := listedAsset(t, m, repo)
	if err := m.ApplyViolationFrozen(ctx, freezeEvent(frozen.ID, uuid.New())); err != nil {
		t.Fatal(err)
	}
	repo.outbox = nil
	ver := cache.ver
	for range 2 {
		if err := m.ApplyViolationEnforced(ctx, freezeEvent(a.ID, uuid.New())); err != nil {
			t.Fatal(err)
		}
	}
	if _, ok := repo.byID[a.ID]; ok || len(repo.outbox) != 1 || repo.outbox[0].RoutingKey != TopicAssetDelisted || cache.ver == ver {
		t.Fatalf("listed asset: removed once with asset.delisted: %+v", repo.outbox)
	}
	if err := m.ApplyViolationEnforced(ctx, freezeEvent(frozen.ID, uuid.New())); err != nil || len(repo.outbox) != 1 {
		t.Fatalf("a frozen asset is already off sale: %v %+v", err, repo.outbox)
	}
	if f, _ := repo.IsFrozen(ctx, frozen.ID); f {
		t.Fatal("the freeze goes with the asset")
	}
	if err := m.ApplyViolationEnforced(ctx, []byte(`{`)); !errors.Is(err, queue.ErrPermanent) {
		t.Fatalf("bad payload: %v", err)
	}
}

// Phase 8: a removal overturned on appeal brings the asset back, paused.
func TestViolationRestored_BringsAssetBackPaused(t *testing.T) {
	m, repo, _ := marketFixture(t)
	ctx := context.Background()
	a := listedAsset(t, m, repo)
	if err := m.ApplyViolationEnforced(ctx, freezeEvent(a.ID, uuid.New())); err != nil {
		t.Fatal(err)
	}
	for range 2 {
		if err := m.ApplyViolationRestored(ctx, freezeEvent(a.ID, uuid.New())); err != nil {
			t.Fatal(err)
		}
	}
	if got, ok := repo.byID[a.ID]; !ok || got.SaleStatus != entity.SalePaused {
		t.Fatalf("restored paused: %+v", got)
	}
	if _, err := m.List(ctx, a.OwnerID, a.ID); err != nil {
		t.Fatalf("the seller can list it again: %v", err)
	}
	if err := m.ApplyViolationRestored(ctx, []byte(`{`)); !errors.Is(err, queue.ErrPermanent) {
		t.Fatalf("bad payload: %v", err)
	}
}
