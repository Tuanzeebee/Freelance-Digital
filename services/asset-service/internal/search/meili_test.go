package search

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestQueryFilter_RendersValidatedValues(t *testing.T) {
	lo, hi := int64(1000), int64(50000)
	got := Query{Category: "ui-kit", AssetType: "template_web", MinVND: &lo, MaxVND: &hi}.Filter()
	want := `NOT demo = true AND category = "ui-kit" AND asset_type = "template_web" AND price_vnd >= 1000 AND price_vnd <= 50000`
	if got != want {
		t.Fatalf("got %s", got)
	}
	if (Query{}).Filter() != "NOT demo = true" {
		t.Fatal("demo listings must stay out of a public search")
	}
	if (Query{IncludeDemo: true}).Filter() != "" {
		t.Fatal("a sandbox search has no filter of its own")
	}
}

func TestSearch_Unreachable_ErrUnavailable(t *testing.T) {
	_, err := New("http://127.0.0.1:1", "k").Search(context.Background(), Query{Page: 1, PerPage: 1})
	if !errors.Is(err, ErrUnavailable) {
		t.Fatalf("want ErrUnavailable, got %v", err)
	}
}

// Documents indexed before detection_level left the API still hold it until a reindex.
func TestSearch_OldDocument_OnlyPublicFieldsLeave(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write([]byte(`{"hits":[{"id":"8b1b3c0e-0c5c-4a5e-9d9c-0d3f1b2a4c5d","title":"Kit","tags":["a"],"price_vnd":1000,
			"detection_level":"safe","popularity":7,"listed_at_ts":5,"images":[],"licenses":[]}],"page":1,"totalPages":1,"totalHits":1}`))
	}))
	defer srv.Close()
	res, err := New(srv.URL, "k").Search(context.Background(), Query{Page: 1, PerPage: 1})
	if err != nil || len(res.Hits) != 1 || res.TotalHits != 1 {
		t.Fatalf("%v %+v", err, res)
	}
	hit := string(res.Hits[0])
	if strings.Contains(hit, "detection_level") || strings.Contains(hit, "safe") {
		t.Fatalf("stale level leaked: %s", hit)
	}
	for _, want := range []string{`"title":"Kit"`, `"price_vnd":1000`, `"popularity":7`, `"listed_at_ts":5`, `"tags":["a"]`} {
		if !strings.Contains(hit, want) {
			t.Errorf("hit lost %s: %s", want, hit)
		}
	}
}
