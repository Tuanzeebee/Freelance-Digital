package usecase

import (
	"context"
	"encoding/json"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/queue"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/repository"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/search"
)

type fakeSandbox struct {
	on      map[uuid.UUID]bool
	applied bool
	owned   []uuid.UUID
	events  []repository.OutboxEvent
	rows    []*entity.Asset
}

func (f *fakeSandbox) SetSandboxAccount(_ context.Context, id uuid.UUID, on bool, _ time.Time, ev func(uuid.UUID) repository.OutboxEvent) (bool, error) {
	if !f.applied {
		return false, nil
	}
	f.on[id] = on
	for _, a := range f.owned {
		f.events = append(f.events, ev(a))
	}
	return true, nil
}
func (f *fakeSandbox) IsSandboxAccount(_ context.Context, id uuid.UUID) (bool, error) { return f.on[id], nil }
func (f *fakeSandbox) ListSandboxListed(context.Context, int32) ([]*entity.Asset, error) {
	return f.rows, nil
}

func sandboxPayload(id uuid.UUID, on bool) []byte {
	b, _ := json.Marshal(map[string]any{"event_id": uuid.NewString(), "account_id": id, "sandbox": on, "at": time.Now().UTC()})
	return b
}

func TestMarket_ApplySandboxChanged_InvalidatesAndRefreshesSearch(t *testing.T) {
	cache := &memCache{data: map[string][]byte{}}
	asset, seller := uuid.New(), uuid.New()
	f := &fakeSandbox{on: map[uuid.UUID]bool{}, applied: true, owned: []uuid.UUID{asset}}
	m := NewMarketUsecase(newFakeAssetRepo(), nil, cache)
	m.SetSandbox(f)
	before := cache.ver
	if err := m.ApplySandboxChanged(context.Background(), sandboxPayload(seller, true)); err != nil {
		t.Fatal(err)
	}
	if !f.on[seller] || cache.ver == before || len(f.events) != 1 || f.events[0].RoutingKey != TopicAssetUpdated {
		t.Fatalf("on=%v ver=%d events=%+v", f.on[seller], cache.ver, f.events)
	}
}

func TestMarket_ApplySandboxChanged_StaleEvent_KeepsCache(t *testing.T) {
	cache := &memCache{data: map[string][]byte{}}
	m := NewMarketUsecase(newFakeAssetRepo(), nil, cache)
	m.SetSandbox(&fakeSandbox{on: map[uuid.UUID]bool{}})
	before := cache.ver
	if err := m.ApplySandboxChanged(context.Background(), sandboxPayload(uuid.New(), true)); err != nil {
		t.Fatal(err)
	}
	if cache.ver != before {
		t.Fatal("a stale event invalidated the cache")
	}
}

func TestMarket_ApplySandboxChanged_BadPayload_Permanent(t *testing.T) {
	m := NewMarketUsecase(newFakeAssetRepo(), nil, nil)
	m.SetSandbox(&fakeSandbox{})
	if err := m.ApplySandboxChanged(context.Background(), []byte(`{}`)); !errors.Is(err, queue.ErrPermanent) {
		t.Fatalf("err = %v", err)
	}
}

func TestSearchSync_SandboxSeller_RemovedFromIndex(t *testing.T) {
	repo := newFakeAssetRepo()
	a := registered(repo, uuid.New())
	a.SaleStatus, a.ListedAt = entity.SaleListed, ptr(time.Now())
	idx := &fakeIndex{docs: map[string]search.Doc{a.ID.String(): {}}}
	s := NewSearchSync(repo, idx)
	s.SetSandbox(&fakeSandbox{on: map[uuid.UUID]bool{a.OwnerID: true}})
	if err := s.Refresh(context.Background(), a.ID); err != nil {
		t.Fatal(err)
	}
	if _, ok := idx.docs[a.ID.String()]; ok {
		t.Fatal("sandbox listing stayed in the search index")
	}
}
