package usecase

import (
	"context"
	"crypto/ed25519"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/repository"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/search"
)

// Business events on fdasmart.events (spec v2 §5.2).
const (
	TopicAssetListed       = "asset.listed"
	TopicAssetDelisted     = "asset.delisted"
	TopicAssetPriceChanged = "asset.price_changed"
	TopicAssetUpdated      = "asset.updated"
)

// Marketplace errors mapped to HTTP codes by the handler.
var (
	ErrPreconditionRequired = errors.New("If-Match required")
	ErrPreconditionFailed   = errors.New("asset changed since it was read")
	ErrNotRegistered        = errors.New("asset is not registered on-chain")
	ErrPriceRequired        = errors.New("both prices are required to list")
)

const (
	maxPageSize     = 48
	defaultPageSize = 24
	maxPriceVND     = 1_000_000_000_000 // 1 trillion VND: sanity bound, not a business rule
)

var (
	weiRe  = regexp.MustCompile(`^[1-9][0-9]{0,77}$`)
	slugRe = regexp.MustCompile(`^[a-z0-9-]{1,64}$`)
)

// Searcher is the read side of the search index (search.Meili).
type Searcher interface {
	Search(ctx context.Context, q search.Query) (*search.Result, error)
}

// PageCache caches marketplace pages (redisx.ListCache). Optional.
type PageCache interface {
	Get(ctx context.Context, key string) ([]byte, error)
	Set(ctx context.Context, key string, v []byte) error
	Invalidate(ctx context.Context) error
}

// MarketUsecase serves owner edits, listing and marketplace reads.
type MarketUsecase struct {
	assets repository.AssetRepository
	search Searcher
	cache  PageCache // nil = no cache
	now    func() time.Time
	// Limits enforces the plan limit on listing (ADR-048 §7); nil = no limit (unit tests).
	Limits *LimitUsecase
	// sandbox backs the testnet wallet rules (ADR-054); nil = off.
	sandbox SandboxStore
	// PE-1 receipts (SetEvidence); nil = evidence off, the report is Part A's.
	evidence     EvidenceReader
	evidenceKeys map[string]ed25519.PublicKey
	explorerBase string
}

// NewMarketUsecase constructs a MarketUsecase; cache may be nil.
func NewMarketUsecase(assets repository.AssetRepository, s Searcher, cache PageCache) *MarketUsecase {
	return &MarketUsecase{assets: assets, search: s, cache: cache, now: time.Now}
}

// ETag is the optimistic-concurrency token of an asset (updated_at, µs).
func ETag(a *entity.Asset) string {
	return `"` + strconv.FormatInt(a.UpdatedAt.UnixMicro(), 10) + `"`
}

func parseETag(v string) (time.Time, bool) {
	v = strings.Trim(strings.TrimPrefix(strings.TrimSpace(v), "W/"), `"`)
	// Caddy's encode appends "-zstd"/"-gzip" to the ETag it compresses and does not strip it
	// from If-Match; the value we issue is digits only, so drop any such suffix.
	v, _, _ = strings.Cut(v, "-")
	us, err := strconv.ParseInt(v, 10, 64)
	if err != nil {
		return time.Time{}, false
	}
	return time.UnixMicro(us), true
}

// Patch is a PATCH /assets/:id body; nil = unchanged.
type Patch struct {
	Title        *string   `json:"title"`
	Description  *string   `json:"description"`
	Category     *string   `json:"category"`
	Tags         *[]string `json:"tags"`
	License      *string   `json:"license"`
	PriceVND     *int64    `json:"price_vnd"`
	PriceAVAXWei *string   `json:"price_avax_wei"`
	// Licenses replaces the whole license set (ADR-050); it cannot be sent
	// with License or the prices, which then become the "from" price.
	Licenses       *[]LicenseInput `json:"licenses"`
	RightsWarranty bool            `json:"rights_warranty"` // required with Licenses (D7.2)
}

func (u *MarketUsecase) validatePatch(ctx context.Context, a *entity.Asset, p *Patch) (repository.MetadataPatch, []string, error) {
	var mp repository.MetadataPatch
	var changed []string
	legacy := p.License != nil || p.PriceVND != nil || p.PriceAVAXWei != nil
	switch {
	case p.Licenses != nil && legacy:
		return mp, nil, &ValidationError{"licenses", "send licenses, or license and prices, not both"}
	case p.Licenses != nil:
		ls, err := checkLicenses(*p.Licenses, p.RightsWarranty, u.now())
		if err != nil {
			return mp, nil, err
		}
		sold, err := u.assets.IssuedSummary(ctx, a.ID)
		if err != nil {
			return mp, nil, err
		}
		if err := checkSoldLicenses(sold, ls); err != nil {
			return mp, nil, err
		}
		vnd, wei, tier := fromPrice(ls)
		mp.Licenses, mp.PriceVND, mp.PriceAVAXWei, mp.License = ls, &vnd, &wei, &tier
		changed = append(changed, "licenses")
	case legacy && len(a.Licenses) > 0:
		// ponytail: the single-license PATCH stays for legacy assets and the E2E
		// scripts; drop it once every client sends licenses.
		return mp, nil, &ValidationError{"licenses", "this asset prices each license; edit licenses instead"}
	}
	if p.Title != nil {
		t, err := checkTitle(*p.Title)
		if err != nil {
			return mp, nil, err
		}
		mp.Title, changed = &t, append(changed, "title")
	}
	if p.Description != nil {
		d, err := checkDescription(*p.Description)
		if err != nil {
			return mp, nil, err
		}
		mp.Description, changed = &d, append(changed, "description")
	}
	if p.Category != nil {
		if err := checkCategory(ctx, u.assets, *p.Category); err != nil {
			return mp, nil, err
		}
		mp.Category, changed = p.Category, append(changed, "category")
	}
	if p.Tags != nil {
		tags := append([]string{}, *p.Tags...)
		if err := normalizeTags(tags); err != nil {
			return mp, nil, err
		}
		mp.Tags, changed = tags, append(changed, "tags")
	}
	if p.License != nil {
		if err := checkLicense(*p.License); err != nil {
			return mp, nil, err
		}
		mp.License, changed = p.License, append(changed, "license")
	}
	if p.PriceVND != nil {
		if *p.PriceVND < 1 || *p.PriceVND > maxPriceVND {
			return mp, nil, &ValidationError{"price_vnd", "must be a positive integer amount of VND"}
		}
		mp.PriceVND, changed = p.PriceVND, append(changed, "price_vnd")
	}
	if p.PriceAVAXWei != nil {
		if !weiRe.MatchString(*p.PriceAVAXWei) {
			return mp, nil, &ValidationError{"price_avax_wei", "must be a positive integer amount of wei as a decimal string"}
		}
		mp.PriceAVAXWei, changed = p.PriceAVAXWei, append(changed, "price_avax_wei")
	}
	if len(changed) == 0 {
		return mp, nil, &ValidationError{"body", "no editable field given"}
	}
	return mp, changed, nil
}

func applyPatch(a *entity.Asset, mp repository.MetadataPatch) {
	set := func(dst *string, v *string) {
		if v != nil {
			*dst = *v
		}
	}
	set(&a.Title, mp.Title)
	set(&a.Description, mp.Description)
	set(&a.Category, mp.Category)
	set(&a.License, mp.License)
	if mp.Tags != nil {
		a.Tags = mp.Tags
	}
	if mp.PriceVND != nil {
		a.PriceVND = mp.PriceVND
	}
	if mp.PriceAVAXWei != nil {
		a.PriceAVAXWei = mp.PriceAVAXWei
		if *a.PriceAVAXWei == "" {
			a.PriceAVAXWei = nil
		}
	}
	if mp.Licenses != nil {
		a.Licenses = mp.Licenses
	}
}

// listedPayload is the asset.listed / asset.price_changed contract, a
// superset of user-service's AssetListedEvent. price_vnd / price_avax_wei
// are the "from" price; licenses carry each tier's price (ADR-050).
func (u *MarketUsecase) listedPayload(a *entity.Asset) map[string]any {
	now := u.now().UTC()
	return map[string]any{
		"event_id": uuid.NewString(), "schema_version": 1, "asset_id": a.ID, "seller_id": a.OwnerID,
		"title": a.Title, "thumbnail_url": thumbnailURL(a), "asset_version": a.Version,
		"price_vnd": a.PriceVND, "price_avax_wei": a.PriceAVAXWei, "licenses": eventLicenses(a),
		"occurred_at": now, "at": now,
	}
}

// thumbnailURL is the cover's thumb path (first approved image), or nil.
func thumbnailURL(a *entity.Asset) any {
	if imgs := a.PublicImages(); len(imgs) > 0 {
		return ImagePath(a.ID, imgs[0].ID, "thumb")
	}
	return nil
}

func platformEvent(topic string, payload any) repository.OutboxEvent {
	return repository.OutboxEvent{Exchange: repository.ExchangePlatformEvents, RoutingKey: topic, Payload: payload}
}

func (u *MarketUsecase) invalidate(ctx context.Context) {
	if u.cache != nil {
		logErr("list cache invalidate", u.cache.Invalidate(ctx))
	}
}

// Update edits metadata/prices under If-Match. Content is immutable here:
// a new bundle is a new version (POST /assets with parent_asset_id).
func (u *MarketUsecase) Update(ctx context.Context, ownerID, id uuid.UUID, ifMatch string, p Patch) (*entity.Asset, error) {
	if strings.TrimSpace(ifMatch) == "" {
		return nil, fmt.Errorf("MarketUsecase.Update: %w", ErrPreconditionRequired)
	}
	a, err := ownedAsset(ctx, u.assets, ownerID, id)
	if err != nil {
		return nil, fmt.Errorf("MarketUsecase.Update: %w", err)
	}
	expected, ok := parseETag(ifMatch)
	if !ok || !expected.Equal(time.UnixMicro(a.UpdatedAt.UnixMicro())) {
		return nil, fmt.Errorf("MarketUsecase.Update: %w", ErrPreconditionFailed)
	}
	mp, changed, err := u.validatePatch(ctx, a, &p)
	if err != nil {
		return nil, fmt.Errorf("MarketUsecase.Update: %w", err)
	}
	applyPatch(a, mp)

	var events []repository.OutboxEvent
	if a.SaleStatus == entity.SaleListed {
		events = append(events, platformEvent(TopicAssetUpdated, map[string]any{
			"event_id": uuid.NewString(), "asset_id": a.ID, "changed_fields": changed, "occurred_at": u.now().UTC(),
		}))
		if mp.PriceVND != nil || mp.PriceAVAXWei != nil {
			events = append(events, platformEvent(TopicAssetPriceChanged, u.listedPayload(a)))
		}
	}
	if err := u.assets.UpdateMetadata(ctx, id, ownerID, expected, mp, events...); err != nil {
		if errors.Is(err, repository.ErrStaleState) {
			return nil, fmt.Errorf("MarketUsecase.Update: %w", ErrPreconditionFailed)
		}
		return nil, fmt.Errorf("MarketUsecase.Update: %w", err)
	}
	if a.SaleStatus == entity.SaleListed {
		u.invalidate(ctx)
	}
	return u.assets.GetByID(ctx, id) // fresh updated_at = new ETag
}

// List puts a REGISTERED asset with both prices on sale (idempotent).
func (u *MarketUsecase) List(ctx context.Context, ownerID, id uuid.UUID) (*entity.Asset, error) {
	a, err := ownedAsset(ctx, u.assets, ownerID, id)
	if err != nil {
		return nil, fmt.Errorf("MarketUsecase.List: %w", err)
	}
	frozen, err := u.assets.IsFrozen(ctx, id)
	if err != nil {
		return nil, fmt.Errorf("MarketUsecase.List: %w", err)
	}
	sold, err := u.assets.IssuedSummary(ctx, id)
	if err != nil {
		return nil, fmt.Errorf("MarketUsecase.List: %w", err)
	}
	if sold.ExclusiveSold {
		return nil, fmt.Errorf("MarketUsecase.List: %w", ErrExclusiveSold)
	}
	switch {
	case frozen:
		return nil, fmt.Errorf("MarketUsecase.List: %w", ErrFrozen)
	case a.SaleStatus == entity.SaleListed:
		return a, nil
	case a.Status != entity.StatusRegistered:
		return nil, fmt.Errorf("MarketUsecase.List: %w", ErrNotRegistered)
	case a.PriceVND == nil:
		return nil, fmt.Errorf("MarketUsecase.List: %w", ErrPriceRequired)
	}
	listed := platformEvent(TopicAssetListed, u.listedPayload(a))
	if u.Limits != nil {
		err = u.Limits.List(ctx, a, listed)
	} else {
		err = u.assets.SetSaleStatus(ctx, id, ownerID, a.SaleStatus, entity.SaleListed, listed)
	}
	if err != nil {
		return nil, fmt.Errorf("MarketUsecase.List: %w", err)
	}
	u.invalidate(ctx)
	return u.assets.GetByID(ctx, id)
}

// Unlist pauses a listed asset (idempotent). Off-chain only.
func (u *MarketUsecase) Unlist(ctx context.Context, ownerID, id uuid.UUID) (*entity.Asset, error) {
	a, err := ownedAsset(ctx, u.assets, ownerID, id)
	if err != nil {
		return nil, fmt.Errorf("MarketUsecase.Unlist: %w", err)
	}
	if a.SaleStatus != entity.SaleListed {
		return a, nil
	}
	err = u.assets.SetSaleStatus(ctx, id, ownerID, entity.SaleListed, entity.SalePaused,
		platformEvent(TopicAssetDelisted, u.delistedPayload(a)))
	if err != nil {
		return nil, fmt.Errorf("MarketUsecase.Unlist: %w", err)
	}
	u.invalidate(ctx)
	return u.assets.GetByID(ctx, id)
}

// Detail returns the full asset to its owner, the public projection of a
// LISTED asset to anyone else, the same projection of an off-sale asset to a
// buyer who still holds a right to it (an exclusive sale pauses the asset,
// ADR-050 D3, and the page is where buyers download), and ErrNotFound otherwise.
func (u *MarketUsecase) Detail(ctx context.Context, viewer *uuid.UUID, id uuid.UUID) (full *entity.Asset, public *entity.PublicAsset, err error) {
	a, err := u.viewable(ctx, viewer, id)
	if err != nil {
		return nil, nil, fmt.Errorf("MarketUsecase.Detail: %w", err)
	}
	if viewer != nil && *viewer == a.OwnerID {
		return a, nil, nil
	}
	p := a.Public()
	return nil, &p, nil
}

// viewable loads an asset the viewer may see (the rule of Detail).
func (u *MarketUsecase) viewable(ctx context.Context, viewer *uuid.UUID, id uuid.UUID) (*entity.Asset, error) {
	return canView(ctx, u.assets, viewer, id)
}

// canView is the listing rule: listed, or the owner, or an entitled buyer; ErrNotFound otherwise.
func canView(ctx context.Context, assets repository.AssetRepository, viewer *uuid.UUID, id uuid.UUID) (*entity.Asset, error) {
	a, err := assets.GetByID(ctx, id)
	if err != nil {
		return nil, fmt.Errorf("viewable: %w", err)
	}
	if a.SaleStatus == entity.SaleListed || (viewer != nil && *viewer == a.OwnerID) {
		return a, nil
	}
	if viewer != nil {
		entitled, err := assets.HasEntitlement(ctx, id, *viewer)
		if err != nil {
			return nil, fmt.Errorf("viewable: %w", err)
		}
		if entitled {
			return a, nil
		}
	}
	return nil, fmt.Errorf("viewable: %w", repository.ErrNotFound)
}

// BrowseInput is GET /assets.
type BrowseInput struct {
	Sort, Category, AssetType, Cursor string
	Limit                             int
	Sandbox                           bool // the viewer has the SANDBOX role (ADR-054)
}

// Page is one marketplace page; NextCursor is empty on the last page.
type Page[T any] struct {
	Items      []T    `json:"items"`
	NextCursor string `json:"next_cursor,omitempty"`
}

type cursor struct {
	Sort     string     `json:"s"`
	ListedAt *time.Time `json:"t,omitempty"`
	Price    *int64     `json:"p,omitempty"`
	Pop      *int64     `json:"o,omitempty"`
	Created  *time.Time `json:"c,omitempty"`
	ID       uuid.UUID  `json:"i"`
}

func encodeCursor(c cursor) string {
	b, _ := json.Marshal(c)
	return base64.RawURLEncoding.EncodeToString(b)
}

func decodeCursor(s, sort string) (*cursor, error) {
	if s == "" {
		return nil, nil
	}
	b, err := base64.RawURLEncoding.DecodeString(s)
	var c cursor
	if err != nil || json.Unmarshal(b, &c) != nil || c.Sort != sort {
		return nil, &ValidationError{"cursor", "invalid cursor for this sort"}
	}
	return &c, nil
}

func pageSize(n int) int32 {
	if n <= 0 {
		return defaultPageSize
	}
	if n > maxPageSize {
		return maxPageSize
	}
	return int32(n)
}

func optional(field, v string, ok bool) (*string, error) {
	if v == "" {
		return nil, nil
	}
	if !ok {
		return nil, &ValidationError{field, "unknown value"}
	}
	return &v, nil
}

// Browse lists LISTED assets with keyset pagination (no duplicates or gaps
// when assets are listed meanwhile).
func (u *MarketUsecase) Browse(ctx context.Context, in BrowseInput) (*Page[entity.PublicAsset], error) {
	if in.Sort == "" {
		in.Sort = repository.SortNewest
	}
	switch in.Sort {
	case repository.SortNewest, repository.SortPriceAsc, repository.SortPriceDesc, repository.SortPopular:
	default:
		return nil, &ValidationError{"sort", "must be newest, price_asc, price_desc or popular"}
	}
	category, err := optional("category", in.Category, slugRe.MatchString(in.Category))
	if err != nil {
		return nil, err
	}
	assetType, err := optional("asset_type", in.AssetType, assetTypes[in.AssetType])
	if err != nil {
		return nil, err
	}
	cur, err := decodeCursor(in.Cursor, in.Sort)
	if err != nil {
		return nil, err
	}
	limit := pageSize(in.Limit)
	includeDemo := in.Sandbox && u.sandbox != nil

	cacheKey := fmt.Sprintf("%s|%s|%s|%s|%d", in.Sort, in.Category, in.AssetType, in.Cursor, limit)
	if includeDemo { // a public page must never come from this cache entry
		cacheKey = "demo|" + cacheKey
	}
	if u.cache != nil {
		if b, err := u.cache.Get(ctx, cacheKey); err == nil && b != nil {
			var p Page[entity.PublicAsset]
			if json.Unmarshal(b, &p) == nil {
				return &p, nil
			}
		} else if err != nil {
			log.Printf("list cache get: %v", err) // Redis down: serve from DB
		}
	}

	q := repository.ListQuery{Sort: in.Sort, Category: category, AssetType: assetType, Limit: limit + 1, IncludeDemo: includeDemo}
	if cur != nil {
		q.AfterListedAt, q.AfterPrice, q.AfterPopularity, q.AfterID = cur.ListedAt, cur.Price, cur.Pop, cur.ID
	}
	rows, err := u.assets.ListListed(ctx, q)
	if err != nil {
		return nil, fmt.Errorf("MarketUsecase.Browse: %w", err)
	}
	page := &Page[entity.PublicAsset]{Items: make([]entity.PublicAsset, 0, len(rows))}
	if len(rows) > int(limit) {
		last := rows[limit-1]
		pop := last.Popularity
		page.NextCursor = encodeCursor(cursor{Sort: in.Sort, ListedAt: last.ListedAt, Price: last.PriceVND, Pop: &pop, ID: last.ID})
		rows = rows[:limit]
	}
	isDemo := demoSellers(u.sandbox)
	for _, a := range rows {
		p := a.Public()
		if includeDemo {
			if p.Demo, err = isDemo(ctx, a.OwnerID); err != nil {
				return nil, fmt.Errorf("MarketUsecase.Browse: %w", err)
			}
		}
		page.Items = append(page.Items, p)
	}
	if u.cache != nil {
		if b, err := json.Marshal(page); err == nil {
			logErr("list cache set", u.cache.Set(ctx, cacheKey, b))
		}
	}
	return page, nil
}

// SearchInput is GET /assets/search.
type SearchInput struct {
	Q, Category, AssetType, Sort string
	MinVND, MaxVND               *int64
	Page, Limit                  int
	Sandbox                      bool // the viewer has the SANDBOX role (ADR-054)
}

// Search queries the index; search.ErrUnavailable surfaces as 503.
func (u *MarketUsecase) Search(ctx context.Context, in SearchInput) (*search.Result, error) {
	if len([]rune(in.Q)) > 200 {
		return nil, &ValidationError{"q", "at most 200 characters"}
	}
	if in.Category != "" && !slugRe.MatchString(in.Category) {
		return nil, &ValidationError{"category", "unknown value"}
	}
	if in.AssetType != "" && !assetTypes[in.AssetType] {
		return nil, &ValidationError{"asset_type", "unknown value"}
	}
	switch in.Sort {
	case "", "relevance", "newest", "price_asc", "price_desc", "popular":
	default:
		return nil, &ValidationError{"sort", "must be relevance, newest, price_asc, price_desc or popular"}
	}
	if in.Page < 1 {
		in.Page = 1
	}
	if in.Page > 100 {
		return nil, &ValidationError{"page", "at most 100"}
	}
	res, err := u.search.Search(ctx, search.Query{
		Q: in.Q, Category: in.Category, AssetType: in.AssetType, MinVND: in.MinVND, MaxVND: in.MaxVND,
		Sort: in.Sort, Page: in.Page, PerPage: int(pageSize(in.Limit)), IncludeDemo: in.Sandbox,
	})
	if err != nil {
		return nil, fmt.Errorf("MarketUsecase.Search: %w", err)
	}
	return res, nil
}

// Mine lists the caller's own assets (any status), newest first.
func (u *MarketUsecase) Mine(ctx context.Context, ownerID uuid.UUID, status, cursorStr string, limit int) (*Page[*entity.Asset], error) {
	var st *string
	if status != "" {
		st = &status
	}
	cur, err := decodeCursor(cursorStr, "mine")
	if err != nil {
		return nil, err
	}
	n := pageSize(limit)
	var after *time.Time
	var afterID uuid.UUID
	if cur != nil {
		after, afterID = cur.Created, cur.ID
	}
	rows, err := u.assets.ListOwner(ctx, ownerID, st, after, afterID, n+1)
	if err != nil {
		return nil, fmt.Errorf("MarketUsecase.Mine: %w", err)
	}
	page := &Page[*entity.Asset]{Items: rows}
	if len(rows) > int(n) {
		last := rows[n-1]
		created := last.CreatedAt
		page.NextCursor = encodeCursor(cursor{Sort: "mine", Created: &created, ID: last.ID})
		page.Items = rows[:n]
	}
	return page, nil
}

// Categories lists active categories.
func (u *MarketUsecase) Categories(ctx context.Context) ([]entity.Category, error) {
	c, err := u.assets.ListCategories(ctx)
	if err != nil {
		return nil, fmt.Errorf("MarketUsecase.Categories: %w", err)
	}
	return c, nil
}

// SearchSync keeps the index in step with listing events (asset-worker):
// LISTED assets are upserted from the DB, anything else is removed.
type SearchSync struct {
	assets  repository.AssetRepository
	index   Indexer
	sandbox SandboxStore // nil = off (ADR-054)
}

// Indexer is the write side of the search index (search.Meili).
type Indexer interface {
	Upsert(ctx context.Context, docs ...search.Doc) error
	Delete(ctx context.Context, id string) error
	DeleteAll(ctx context.Context) error
}

// NewSearchSync constructs a SearchSync.
func NewSearchSync(assets repository.AssetRepository, index Indexer) *SearchSync {
	return &SearchSync{assets: assets, index: index}
}

// Handle applies one asset.listed/delisted/price_changed/updated event. The
// DB is the source of truth, so ordering and duplicates do not matter.
func (s *SearchSync) Handle(ctx context.Context, payload []byte) error {
	var evt struct {
		AssetID string `json:"asset_id"`
	}
	id, err := parseEvent(payload, &evt, func() string { return evt.AssetID })
	if err != nil {
		return fmt.Errorf("SearchSync.Handle: %w", err)
	}
	if err := s.Refresh(ctx, id); err != nil {
		return fmt.Errorf("SearchSync.Handle: %w", err)
	}
	return nil
}

// Refresh makes the index agree with the DB for one asset.
func (s *SearchSync) Refresh(ctx context.Context, id uuid.UUID) error {
	a, err := s.assets.GetByID(ctx, id)
	if err != nil && !errors.Is(err, repository.ErrNotFound) {
		return fmt.Errorf("SearchSync.Refresh: %w", err)
	}
	if a == nil || a.SaleStatus != entity.SaleListed {
		err = s.index.Delete(ctx, id.String())
	} else {
		d := search.DocOf(a)
		// ADR-054: demo listings are flagged, and only a sandbox search returns them.
		if d.Demo, err = demoSellers(s.sandbox)(ctx, a.OwnerID); err != nil {
			return fmt.Errorf("SearchSync.Refresh: %w", err)
		}
		err = s.index.Upsert(ctx, d)
	}
	if err != nil {
		return fmt.Errorf("SearchSync.Refresh: %w", err)
	}
	return nil
}

// Reindex rebuilds the index from the DB (`asset-worker reindex`).
func (s *SearchSync) Reindex(ctx context.Context) (int, error) {
	if err := s.index.DeleteAll(ctx); err != nil {
		return 0, fmt.Errorf("SearchSync.Reindex: %w", err)
	}
	total, after := 0, uuid.Nil
	isDemo := demoSellers(s.sandbox)
	for {
		rows, err := s.assets.ListAllListed(ctx, after, 500)
		if err != nil {
			return total, fmt.Errorf("SearchSync.Reindex: %w", err)
		}
		if len(rows) == 0 {
			return total, nil
		}
		docs := make([]search.Doc, len(rows))
		for i, a := range rows {
			docs[i] = search.DocOf(a)
			if docs[i].Demo, err = isDemo(ctx, a.OwnerID); err != nil {
				return total, fmt.Errorf("SearchSync.Reindex: %w", err)
			}
		}
		if err := s.index.Upsert(ctx, docs...); err != nil {
			return total, fmt.Errorf("SearchSync.Reindex: %w", err)
		}
		total += len(rows)
		after = rows[len(rows)-1].ID
	}
}
