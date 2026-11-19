package search

import (
	"context"
	"errors"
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
