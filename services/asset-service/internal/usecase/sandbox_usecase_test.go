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
func (f *fakeSandbox) IsSandboxAccount(_ context.Context, id uuid.UUID) (bool, error) {
	return f.on[id], nil
}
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

type capturingSearcher struct{ q search.Query }

func (s *capturingSearcher) Search(_ context.Context, q search.Query) (*search.Result, error) {
	s.q = q
	return &search.Result{}, nil
}

func listedDemo(repo *fakeAssetRepo) *entity.Asset {
	a := registered(repo, uuid.New())
	a.SaleStatus, a.ListedAt = entity.SaleListed, ptr(time.Now())
	return a
}

func TestBrowse_SandboxViewer_GetsDemoListingsFlagged(t *testing.T) {
	repo := newFakeAssetRepo()
	a := listedDemo(repo)
	m := NewMarketUsecase(repo, nil, nil)
	m.SetSandbox(&fakeSandbox{on: map[uuid.UUID]bool{a.OwnerID: true}})
	page, err := m.Browse(context.Background(), BrowseInput{Sandbox: true})
	if err != nil {
		t.Fatal(err)
	}
	if !repo.lastList.IncludeDemo || len(page.Items) != 1 || !page.Items[0].Demo {
		t.Fatalf("query %+v, items %+v", repo.lastList, page.Items)
	}
}

func TestBrowse_RegularViewer_NeverAsksForDemoListings(t *testing.T) {
	repo := newFakeAssetRepo()
	a := listedDemo(repo)
	m := NewMarketUsecase(repo, nil, nil)
	m.SetSandbox(&fakeSandbox{on: map[uuid.UUID]bool{a.OwnerID: true}})
	if _, err := m.Browse(context.Background(), BrowseInput{}); err != nil {
		t.Fatal(err)
	}
	if repo.lastList.IncludeDemo {
		t.Fatal("a public page asked for demo listings")
	}
}

func TestBrowse_SandboxPage_NotServedToPublicFromCache(t *testing.T) {
	repo := newFakeAssetRepo()
	a := listedDemo(repo)
	m := NewMarketUsecase(repo, nil, &memCache{data: map[string][]byte{}})
	m.SetSandbox(&fakeSandbox{on: map[uuid.UUID]bool{a.OwnerID: true}})
	ctx := context.Background()
	if _, err := m.Browse(ctx, BrowseInput{Sandbox: true}); err != nil {
		t.Fatal(err)
	}
	page, err := m.Browse(ctx, BrowseInput{})
	if err != nil {
		t.Fatal(err)
	}
	if repo.lastList.IncludeDemo || (len(page.Items) == 1 && page.Items[0].Demo) {
		t.Fatalf("the public page came from the sandbox cache: %+v", page.Items)
	}
}

func TestSearch_DemoListingsFollowTheViewer(t *testing.T) {
	s := &capturingSearcher{}
	m := NewMarketUsecase(newFakeAssetRepo(), s, nil)
	ctx := context.Background()
	if _, err := m.Search(ctx, SearchInput{Q: "x", Limit: 12}); err != nil {
		t.Fatal(err)
	}
	if s.q.IncludeDemo || s.q.PerPage != 12 {
		t.Fatalf("public search: %+v", s.q)
	}
	if _, err := m.Search(ctx, SearchInput{Q: "x", Sandbox: true}); err != nil {
		t.Fatal(err)
	}
	if !s.q.IncludeDemo || s.q.PerPage != defaultPageSize {
		t.Fatalf("sandbox search: %+v", s.q)
	}
}

func TestSearchSync_Reindex_FlagsDemoListings(t *testing.T) {
	repo := newFakeAssetRepo()
	a := listedDemo(repo)
	idx := &fakeIndex{docs: map[string]search.Doc{}}
	s := NewSearchSync(repo, idx)
	s.SetSandbox(&fakeSandbox{on: map[uuid.UUID]bool{a.OwnerID: true}})
	if _, err := s.Reindex(context.Background()); err != nil {
		t.Fatal(err)
	}
	if !idx.docs[a.ID.String()].Demo {
		t.Fatal("reindex lost the demo flag")
	}
}

func TestSearchSync_SandboxSeller_IndexedAsDemo(t *testing.T) {
	repo := newFakeAssetRepo()
	a := registered(repo, uuid.New())
	a.SaleStatus, a.ListedAt = entity.SaleListed, ptr(time.Now())
	idx := &fakeIndex{docs: map[string]search.Doc{a.ID.String(): {}}}
	s := NewSearchSync(repo, idx)
	s.SetSandbox(&fakeSandbox{on: map[uuid.UUID]bool{a.OwnerID: true}})
	if err := s.Refresh(context.Background(), a.ID); err != nil {
		t.Fatal(err)
	}
	if d, ok := idx.docs[a.ID.String()]; !ok || !d.Demo {
		t.Fatalf("doc = %+v, want it flagged as demo", d)
	}
}
