package usecase

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/repository"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/search"
)

// memCache is a PageCache with a version counter like redisx.ListCache.
type memCache struct {
	ver  int
	data map[string][]byte
}

func (m *memCache) k(key string) string { return fmt.Sprint(m.ver, key) }
func (m *memCache) Get(_ context.Context, key string) ([]byte, error) {
	return m.data[m.k(key)], nil
}
func (m *memCache) Set(_ context.Context, key string, v []byte) error {
	m.data[m.k(key)] = v
	return nil
}
func (m *memCache) Invalidate(context.Context) error { m.ver++; return nil }

type fakeSearch struct {
	q   search.Query
	err error
}

func (f *fakeSearch) Search(_ context.Context, q search.Query) (*search.Result, error) {
	f.q = q
	return &search.Result{Hits: []json.RawMessage{}}, f.err
}

func ptr[T any](v T) *T { return &v }

func marketFixture(t *testing.T) (*MarketUsecase, *fakeAssetRepo, *memCache) {
	t.Helper()
	repo := newFakeAssetRepo()
	cache := &memCache{data: map[string][]byte{}}
	return NewMarketUsecase(repo, &fakeSearch{}, cache), repo, cache
}

func registered(repo *fakeAssetRepo, owner uuid.UUID) *entity.Asset {
	a := &entity.Asset{
		ID: uuid.New(), OwnerID: owner, Title: "Landing kit", Status: entity.StatusRegistered,
		SaleStatus: entity.SaleDraft, Category: "web-template", AssetType: "template_web", Version: 1,
		UpdatedAt: time.UnixMicro(time.Now().UnixMicro()), DetectionReport: []byte(`{"secret":1}`),
	}
	repo.byID[a.ID] = a
	return a
}

func TestUpdate_ETagRules(t *testing.T) {
	m, repo, _ := marketFixture(t)
	a := registered(repo, uuid.New())
	p := Patch{Title: ptr("New title ok")}

	if _, err := m.Update(context.Background(), a.OwnerID, a.ID, "", p); !errors.Is(err, ErrPreconditionRequired) {
		t.Fatalf("missing If-Match: want 428, got %v", err)
	}
	if _, err := m.Update(context.Background(), a.OwnerID, a.ID, `"123"`, p); !errors.Is(err, ErrPreconditionFailed) {
		t.Fatalf("old ETag: want 412, got %v", err)
	}
	etag := ETag(a)
	got, err := m.Update(context.Background(), a.OwnerID, a.ID, etag, p)
	if err != nil || got.Title != "New title ok" || ETag(got) == etag {
		t.Fatalf("valid update must apply and change the ETag: %v %+v", err, got)
	}
	if _, err := m.Update(context.Background(), a.OwnerID, a.ID, etag, p); !errors.Is(err, ErrPreconditionFailed) {
		t.Fatalf("reusing the old ETag after an update: want 412, got %v", err)
	}
	if _, err := m.Update(context.Background(), uuid.New(), a.ID, ETag(got), p); !errors.Is(err, repository.ErrNotFound) {
		t.Fatalf("other owner: want 404, got %v", err)
	}
}

// Caddy's encode appends "-zstd"/"-gzip" to strong ETags and only strips it from If-None-Match,
// so browsers behind it send If-Match: "<micros>-zstd".
func TestUpdate_ProxyEncodedETag_Applies(t *testing.T) {
	for _, enc := range []string{"zstd", "gzip", "br"} {
		m, repo, _ := marketFixture(t)
		a := registered(repo, uuid.New())
		etag := strings.TrimSuffix(ETag(a), `"`) + "-" + enc + `"`
		if _, err := m.Update(context.Background(), a.OwnerID, a.ID, etag, Patch{Title: ptr("New title ok")}); err != nil {
			t.Fatalf("%s: If-Match %s must match, got %v", enc, etag, err)
		}
	}
}

func TestUpdate_InvalidValues_ValidationError(t *testing.T) {
	for name, p := range map[string]Patch{
		"empty":       {},
		"zero vnd":    {PriceVND: ptr(int64(0))},
		"float wei":   {PriceAVAXWei: ptr("1.5")},
		"leading 0":   {PriceAVAXWei: ptr("0123")},
		"79 digits":   {PriceAVAXWei: ptr("1" + strings.Repeat("0", 78))},
		"bad cat":     {Category: ptr("nope")},
		"short title": {Title: ptr("abc")},
	} {
		m, repo, _ := marketFixture(t)
		a := registered(repo, uuid.New())
		var ve *ValidationError
		if _, err := m.Update(context.Background(), a.OwnerID, a.ID, ETag(a), p); !errors.As(err, &ve) {
			t.Fatalf("%s: want ValidationError, got %v", name, err)
		}
	}
}

func TestListUnlist_EventsAndIdempotency(t *testing.T) {
	m, repo, _ := marketFixture(t)
	owner := uuid.New()
	a := registered(repo, owner)

	if _, err := m.List(context.Background(), owner, a.ID); !errors.Is(err, ErrPriceRequired) {
		t.Fatalf("no prices: want ErrPriceRequired, got %v", err)
	}
	repo.byID[a.ID].Status = entity.StatusPassed
	if _, err := m.List(context.Background(), owner, a.ID); !errors.Is(err, ErrNotRegistered) {
		t.Fatalf("not registered: want ErrNotRegistered, got %v", err)
	}
	repo.byID[a.ID].Status = entity.StatusRegistered

	cur, _ := repo.GetByID(context.Background(), a.ID)
	if _, err := m.Update(context.Background(), owner, a.ID, ETag(cur), Patch{
		PriceVND: ptr(int64(250000)), PriceAVAXWei: ptr("150000000000000000000000")}); err != nil {
		t.Fatal(err)
	}
	if len(repo.outbox) != 0 {
		t.Fatal("editing an unlisted asset publishes nothing")
	}
	listed, err := m.List(context.Background(), owner, a.ID)
	if err != nil || listed.SaleStatus != entity.SaleListed {
		t.Fatalf("want LISTED, got %v %+v", err, listed)
	}
	e := repo.outbox[0]
	p := e.Payload.(map[string]any)
	if e.Exchange != repository.ExchangePlatformEvents || e.RoutingKey != TopicAssetListed ||
		p["seller_id"] != owner || *(p["price_avax_wei"].(*string)) != "150000000000000000000000" || p["title"] != "Landing kit" {
		t.Fatalf("asset.listed contract broken: %+v", e)
	}
	if _, err := m.List(context.Background(), owner, a.ID); err != nil || len(repo.outbox) != 1 {
		t.Fatal("listing twice must be a no-op")
	}

	// Price change while listed → asset.updated + asset.price_changed.
	cur, _ = repo.GetByID(context.Background(), a.ID)
	if _, err := m.Update(context.Background(), owner, a.ID, ETag(cur), Patch{PriceVND: ptr(int64(300000))}); err != nil {
		t.Fatal(err)
	}
	if len(repo.outbox) != 3 || repo.outbox[1].RoutingKey != TopicAssetUpdated || repo.outbox[2].RoutingKey != TopicAssetPriceChanged {
		t.Fatalf("want updated + price_changed, got %+v", repo.outbox)
	}

	paused, err := m.Unlist(context.Background(), owner, a.ID)
	if err != nil || paused.SaleStatus != entity.SalePaused || repo.outbox[3].RoutingKey != TopicAssetDelisted {
		t.Fatalf("want PAUSED + asset.delisted, got %v %+v", err, paused)
	}
	if _, err := m.Unlist(context.Background(), owner, a.ID); err != nil || len(repo.outbox) != 4 {
		t.Fatal("unlisting twice must be a no-op")
	}
}

func TestDetail_PublicOnlyWhenListed_OwnerSeesAll(t *testing.T) {
	m, repo, _ := marketFixture(t)
	owner := uuid.New()
	a := registered(repo, owner)
	stranger := uuid.New()

	if _, _, err := m.Detail(context.Background(), &stranger, a.ID); !errors.Is(err, repository.ErrNotFound) {
		t.Fatalf("unlisted to stranger: want 404, got %v", err)
	}
	repo.byID[a.ID].SaleStatus = entity.SaleListed
	full, public, err := m.Detail(context.Background(), nil, a.ID)
	if err != nil || full != nil || public == nil {
		t.Fatalf("guest must get the public projection: %v", err)
	}
	b, _ := json.Marshal(public)
	for _, leak := range []string{"status", "detection_report", "secret", "staging", "attestation", "owner_id"} {
		if strings.Contains(string(b), `"`+leak) {
			t.Fatalf("public view leaks %q: %s", leak, b)
		}
	}
	if full, _, _ := m.Detail(context.Background(), &owner, a.ID); full == nil {
		t.Fatal("owner must get the full asset")
	}
}

// An exclusive sale takes the asset off sale (ADR-050 D3); its buyers keep their page and download.
func TestDetail_OffSale_BuyerWithActiveRightGetsPublicView(t *testing.T) {
	m, repo, _ := marketFixture(t)
	a := registered(repo, uuid.New())
	a.SaleStatus = entity.SalePaused
	buyer, stranger, order := uuid.New(), uuid.New(), uuid.New()
	repo.grants[order] = repository.Grant{OrderID: order, AssetID: a.ID, AccountID: buyer}

	full, public, err := m.Detail(context.Background(), &buyer, a.ID)
	if err != nil || full != nil || public == nil {
		t.Fatalf("buyer must get the public view only: full=%v public=%v err=%v", full, public, err)
	}
	if _, _, err := m.Detail(context.Background(), &stranger, a.ID); !errors.Is(err, repository.ErrNotFound) {
		t.Fatalf("stranger: want 404, got %v", err)
	}
	if _, _, err := m.Detail(context.Background(), nil, a.ID); !errors.Is(err, repository.ErrNotFound) {
		t.Fatalf("guest: want 404, got %v", err)
	}
	if _, err := repo.RevokeEntitlement(context.Background(), order); err != nil {
		t.Fatal(err)
	}
	if _, _, err := m.Detail(context.Background(), &buyer, a.ID); !errors.Is(err, repository.ErrNotFound) {
		t.Fatalf("refunded buyer: want 404, got %v", err)
	}
}

// seedListed creates n LISTED assets with deliberate ties on price and time.
func seedListed(repo *fakeAssetRepo, n int) {
	base := time.Now().Add(-time.Hour)
	for i := 0; i < n; i++ {
		at := base.Add(time.Duration(i/3) * time.Minute) // 3 share each timestamp
		a := &entity.Asset{
			ID: uuid.New(), OwnerID: uuid.New(), Title: fmt.Sprint("asset ", i), Status: entity.StatusRegistered,
			SaleStatus: entity.SaleListed, ListedAt: &at, PriceVND: ptr(int64(1000 * (i % 5))), PriceAVAXWei: ptr("1"),
			Category: []string{"web-app", "ui-kit"}[i%2], AssetType: "template_web",
		}
		repo.byID[a.ID] = a
	}
}

func browseAll(t *testing.T, m *MarketUsecase, in BrowseInput) []entity.PublicAsset {
	t.Helper()
	var all []entity.PublicAsset
	for pages := 0; ; pages++ {
		p, err := m.Browse(context.Background(), in)
		if err != nil {
			t.Fatal(err)
		}
		all = append(all, p.Items...)
		if p.NextCursor == "" || pages > 100 {
			return all
		}
		in.Cursor = p.NextCursor
	}
}

func TestBrowse_KeysetPagination_NoDuplicatesNoGaps(t *testing.T) {
	m, repo, _ := marketFixture(t)
	seedListed(repo, 50)
	for _, sort := range []string{"newest", "price_asc", "price_desc"} {
		items := browseAll(t, m, BrowseInput{Sort: sort, Limit: 7})
		seen := map[uuid.UUID]bool{}
		for i, it := range items {
			if seen[it.ID] {
				t.Fatalf("%s: duplicate %s", sort, it.ID)
			}
			seen[it.ID] = true
			if i > 0 {
				prev := items[i-1]
				switch sort {
				case "price_asc":
					if *prev.PriceVND > *it.PriceVND {
						t.Fatalf("price_asc out of order at %d", i)
					}
				case "price_desc":
					if *prev.PriceVND < *it.PriceVND {
						t.Fatalf("price_desc out of order at %d", i)
					}
				default:
					if prev.ListedAt.Before(*it.ListedAt) {
						t.Fatalf("newest out of order at %d", i)
					}
				}
			}
		}
		if len(seen) != 50 {
			t.Fatalf("%s: got %d of 50 assets", sort, len(seen))
		}
	}
	if got := browseAll(t, m, BrowseInput{Category: "ui-kit", Limit: 48}); len(got) != 25 {
		t.Fatalf("category filter: got %d, want 25", len(got))
	}
}

func TestBrowse_NewListingDuringPaging_NoDuplicates(t *testing.T) {
	m, repo, _ := marketFixture(t)
	seedListed(repo, 20)
	p1, _ := m.Browse(context.Background(), BrowseInput{Limit: 10})
	seedListed(repo, 1) // listed now → newer than everything on page 1
	now := time.Now()
	for _, a := range repo.byID {
		if a.ListedAt.After(now.Add(-time.Second)) {
			a.ListedAt = &now
		}
	}
	p2, _ := m.Browse(context.Background(), BrowseInput{Limit: 10, Cursor: p1.NextCursor})
	seen := map[uuid.UUID]bool{}
	for _, it := range append(p1.Items, p2.Items...) {
		if seen[it.ID] {
			t.Fatal("duplicate across pages")
		}
		seen[it.ID] = true
	}
	if len(seen) != 20 {
		t.Fatalf("got %d, want the 20 original assets", len(seen))
	}
}

func TestBrowse_BadInput_ValidationError(t *testing.T) {
	m, repo, _ := marketFixture(t)
	seedListed(repo, 5)
	p, _ := m.Browse(context.Background(), BrowseInput{Limit: 2})
	var ve *ValidationError
	for name, in := range map[string]BrowseInput{
		"sort":             {Sort: "random"},
		"cursor garbage":   {Cursor: "!!!"},
		"cursor for other": {Sort: "price_asc", Cursor: p.NextCursor},
		"category":         {Category: "DROP TABLE"},
		"asset type":       {AssetType: "video"},
	} {
		if _, err := m.Browse(context.Background(), in); !errors.As(err, &ve) {
			t.Fatalf("%s: want ValidationError, got %v", name, err)
		}
	}
}

func TestBrowse_UnlistInvalidatesCache(t *testing.T) {
	m, repo, cache := marketFixture(t)
	owner := uuid.New()
	a := registered(repo, owner)
	a.PriceVND, a.PriceAVAXWei = ptr(int64(1)), ptr("1")
	if _, err := m.List(context.Background(), owner, a.ID); err != nil {
		t.Fatal(err)
	}
	if p, _ := m.Browse(context.Background(), BrowseInput{}); len(p.Items) != 1 || len(cache.data) != 1 {
		t.Fatal("first browse must fill the cache")
	}
	if _, err := m.Unlist(context.Background(), owner, a.ID); err != nil {
		t.Fatal(err)
	}
	if p, _ := m.Browse(context.Background(), BrowseInput{}); len(p.Items) != 0 {
		t.Fatal("unlisted asset served from a stale cache")
	}
}

func TestSearch_ValidatesAndPassesFilters(t *testing.T) {
	repo := newFakeAssetRepo()
	fs := &fakeSearch{}
	m := NewMarketUsecase(repo, fs, nil)
	if _, err := m.Search(context.Background(), SearchInput{Q: "react", Category: "ui-kit", MinVND: ptr(int64(5)), Sort: "price_asc"}); err != nil {
		t.Fatal(err)
	}
	if fs.q.Category != "ui-kit" || *fs.q.MinVND != 5 || fs.q.Page != 1 || fs.q.PerPage != 24 {
		t.Fatalf("query not passed through: %+v", fs.q)
	}
	var ve *ValidationError
	for _, in := range []SearchInput{{Category: `x" OR 1=1`}, {Sort: "evil"}, {Q: strings.Repeat("a", 201)}, {Page: 101}} {
		if _, err := m.Search(context.Background(), in); !errors.As(err, &ve) {
			t.Fatalf("%+v: want ValidationError, got %v", in, err)
		}
	}
	fs.err = fmt.Errorf("wrap: %w", search.ErrUnavailable)
	if _, err := m.Search(context.Background(), SearchInput{}); !errors.Is(err, search.ErrUnavailable) {
		t.Fatalf("want ErrUnavailable, got %v", err)
	}
}

type fakeIndex struct {
	docs    map[string]search.Doc
	cleared bool
}

func (f *fakeIndex) Upsert(_ context.Context, docs ...search.Doc) error {
	for _, d := range docs {
		f.docs[d.ID.String()] = d
	}
	return nil
}
func (f *fakeIndex) Delete(_ context.Context, id string) error { delete(f.docs, id); return nil }
func (f *fakeIndex) DeleteAll(context.Context) error {
	f.docs, f.cleared = map[string]search.Doc{}, true
	return nil
}

func TestSearchSync_FollowsDBState(t *testing.T) {
	repo := newFakeAssetRepo()
	idx := &fakeIndex{docs: map[string]search.Doc{}}
	s := NewSearchSync(repo, idx)
	a := registered(repo, uuid.New())
	a.SaleStatus, a.ListedAt = entity.SaleListed, ptr(time.Now())
	evt := event(t, map[string]any{"asset_id": a.ID.String()})

	if err := s.Handle(context.Background(), evt); err != nil || idx.docs[a.ID.String()].Title != "Landing kit" {
		t.Fatalf("listed asset must be indexed: %v", err)
	}
	a.SaleStatus = entity.SalePaused
	_ = s.Handle(context.Background(), evt) // a stale asset.listed after unlist still removes it
	if _, ok := idx.docs[a.ID.String()]; ok {
		t.Fatal("non-LISTED asset must leave the index")
	}
	delete(repo.byID, a.ID)
	if err := s.Handle(context.Background(), evt); err != nil {
		t.Fatalf("deleted asset: %v", err)
	}

	seedListed(repo, 1203)
	n, err := s.Reindex(context.Background())
	if err != nil || n != 1203 || len(idx.docs) != 1203 || !idx.cleared {
		t.Fatalf("reindex: %d docs, %v", n, err)
	}
}

func TestMineAndCategories(t *testing.T) {
	m, repo, _ := marketFixture(t)
	owner := uuid.New()
	for i := 0; i < 3; i++ {
		registered(repo, owner)
	}
	registered(repo, uuid.New())
	page, err := m.Mine(context.Background(), owner, "", "", 2)
	if err != nil || len(page.Items) != 2 || page.NextCursor == "" {
		t.Fatalf("first page of own assets: %v %+v", err, page)
	}
	if p, _ := m.Mine(context.Background(), owner, entity.StatusDraft, "", 10); len(p.Items) != 0 {
		t.Fatal("status filter")
	}
	var ve *ValidationError
	if _, err := m.Mine(context.Background(), owner, "", "garbage!", 10); !errors.As(err, &ve) {
		t.Fatal("bad cursor")
	}
	if c, err := m.Categories(context.Background()); err != nil || len(c) != 1 {
		t.Fatalf("categories: %v", err)
	}
}
