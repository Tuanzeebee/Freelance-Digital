// Package search keeps the Meilisearch `assets` index (LISTED assets only,
// spec v2 §9) and queries it. Plain REST over net/http: the handful of calls
// needed does not justify an SDK dependency.
package search

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
)

const index = "assets"

// ErrUnavailable means Meilisearch could not answer (→ 503 SEARCH_UNAVAILABLE).
var ErrUnavailable = errors.New("search unavailable")

// Doc is one indexed asset: the public projection plus sort keys.
type Doc struct {
	entity.PublicAsset
	ListedAtTS int64 `json:"listed_at_ts"`
	Popularity int64 `json:"popularity"` // 30-day weighted activity (asset-worker rollup)
}

// DocOf builds the index document for a LISTED asset.
func DocOf(a *entity.Asset) Doc {
	d := Doc{PublicAsset: a.Public(), Popularity: a.Popularity}
	if a.ListedAt != nil {
		d.ListedAtTS = a.ListedAt.Unix()
	}
	return d
}

// Query is a validated search request. Filter values must already be
// validated by the caller (slugs / enums / integers) — they are quoted here.
type Query struct {
	Q                   string
	Category, AssetType string
	MinVND, MaxVND      *int64
	Sort                string // relevance, newest, price_asc, price_desc, popular
	Page, PerPage       int
	// IncludeDemo: a sandbox account is searching; everyone else never gets demo listings.
	IncludeDemo bool
}

// Result is one page of hits.
type Result struct {
	Hits       []json.RawMessage `json:"hits"`
	Page       int               `json:"page"`
	TotalPages int               `json:"total_pages"`
	TotalHits  int               `json:"total_hits"`
}

// Meili talks to one Meilisearch instance.
type Meili struct {
	base string
	key  string
	http *http.Client
}

// New returns a client for baseURL (e.g. http://meilisearch:7700).
func New(baseURL, apiKey string) *Meili {
	return &Meili{base: strings.TrimRight(baseURL, "/"), key: apiKey, http: &http.Client{Timeout: 5 * time.Second}}
}

func (m *Meili) do(ctx context.Context, method, path string, body, out any) error {
	var rd io.Reader
	if body != nil {
		b, err := json.Marshal(body)
		if err != nil {
			return fmt.Errorf("search: encode: %w", err)
		}
		rd = bytes.NewReader(b)
	}
	req, err := http.NewRequestWithContext(ctx, method, m.base+path, rd)
	if err != nil {
		return fmt.Errorf("search: %w", err)
	}
	req.Header.Set("Content-Type", "application/json")
	if m.key != "" {
		req.Header.Set("Authorization", "Bearer "+m.key)
	}
	resp, err := m.http.Do(req)
	if err != nil {
		return fmt.Errorf("%w: %v", ErrUnavailable, err)
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 300 {
		msg, _ := io.ReadAll(io.LimitReader(resp.Body, 512))
		if resp.StatusCode >= 500 {
			return fmt.Errorf("%w: %s %s: %d %s", ErrUnavailable, method, path, resp.StatusCode, msg)
		}
		return fmt.Errorf("search: %s %s: %d %s", method, path, resp.StatusCode, msg)
	}
	if out != nil {
		return json.NewDecoder(resp.Body).Decode(out)
	}
	return nil
}

// Setup creates the index and its settings (idempotent; Meili applies them
// asynchronously).
func (m *Meili) Setup(ctx context.Context) error {
	err := m.do(ctx, http.MethodPost, "/indexes", map[string]string{"uid": index, "primaryKey": "id"}, nil)
	if err != nil {
		return fmt.Errorf("search.Setup: %w", err)
	}
	err = m.do(ctx, http.MethodPatch, "/indexes/"+index+"/settings", map[string]any{
		"searchableAttributes": []string{"title", "tags", "description"},
		"filterableAttributes": []string{"category", "asset_type", "license", "price_vnd", "demo"},
		"sortableAttributes":   []string{"price_vnd", "listed_at_ts", "popularity"},
	}, nil)
	if err != nil {
		return fmt.Errorf("search.Setup: %w", err)
	}
	return nil
}

// Upsert adds or replaces documents.
func (m *Meili) Upsert(ctx context.Context, docs ...Doc) error {
	if err := m.do(ctx, http.MethodPost, "/indexes/"+index+"/documents?primaryKey=id", docs, nil); err != nil {
		return fmt.Errorf("search.Upsert: %w", err)
	}
	return nil
}

// Delete removes one document (idempotent).
func (m *Meili) Delete(ctx context.Context, id string) error {
	if err := m.do(ctx, http.MethodDelete, "/indexes/"+index+"/documents/"+url.PathEscape(id), nil, nil); err != nil {
		return fmt.Errorf("search.Delete: %w", err)
	}
	return nil
}

// DeleteAll empties the index (reindex).
func (m *Meili) DeleteAll(ctx context.Context) error {
	if err := m.do(ctx, http.MethodDelete, "/indexes/"+index+"/documents", nil, nil); err != nil {
		return fmt.Errorf("search.DeleteAll: %w", err)
	}
	return nil
}

var sorts = map[string][]string{
	"newest":     {"listed_at_ts:desc"},
	"price_asc":  {"price_vnd:asc"},
	"price_desc": {"price_vnd:desc"},
	"popular":    {"popularity:desc", "listed_at_ts:desc"},
}

// Filter renders the Meilisearch filter expression for q.
func (q Query) Filter() string {
	var parts []string
	if !q.IncludeDemo {
		// Not "demo != true": Meilisearch answers that with nothing while no document
		// in the index has the field yet.
		parts = append(parts, "NOT demo = true")
	}
	if q.Category != "" {
		parts = append(parts, fmt.Sprintf("category = %q", q.Category))
	}
	if q.AssetType != "" {
		parts = append(parts, fmt.Sprintf("asset_type = %q", q.AssetType))
	}
	if q.MinVND != nil {
		parts = append(parts, fmt.Sprintf("price_vnd >= %d", *q.MinVND))
	}
	if q.MaxVND != nil {
		parts = append(parts, fmt.Sprintf("price_vnd <= %d", *q.MaxVND))
	}
	return strings.Join(parts, " AND ")
}

// Search runs q.
func (m *Meili) Search(ctx context.Context, q Query) (*Result, error) {
	body := map[string]any{"q": q.Q, "page": q.Page, "hitsPerPage": q.PerPage}
	if f := q.Filter(); f != "" {
		body["filter"] = f
	}
	if s, ok := sorts[q.Sort]; ok {
		body["sort"] = s
	}
	var out struct {
		Hits       []Doc `json:"hits"`
		Page       int   `json:"page"`
		TotalPages int   `json:"totalPages"`
		TotalHits  int   `json:"totalHits"`
	}
	if err := m.do(ctx, http.MethodPost, "/indexes/"+index+"/search", body, &out); err != nil {
		return nil, fmt.Errorf("search.Search: %w", err)
	}
	// Re-encode through Doc: a document indexed by an older version may hold
	// fields that are not public any more (detection_level).
	hits := make([]json.RawMessage, len(out.Hits))
	for i, d := range out.Hits {
		b, err := json.Marshal(d)
		if err != nil {
			return nil, fmt.Errorf("search.Search: %w", err)
		}
		hits[i] = b
	}
	return &Result{Hits: hits, Page: out.Page, TotalPages: out.TotalPages, TotalHits: out.TotalHits}, nil
}
