package usecase

import (
	"slices"
	"testing"
)

// checkTitle, checkDescription and normalizeTags are the only way a title, description or tag reaches
// storage (POST /assets, PATCH, upload session, MCP draft), so masking is tested here (ADR-067).
func TestFieldChecks_OffensiveWords_Masked(t *testing.T) {
	if got, err := checkTitle("  Template đéo đẹp  "); err != nil || got != "Template *** đẹp" {
		t.Fatalf("title = %q, %v", got, err)
	}
	if got, err := checkDescription("Source code vcl, chạy ngay"); err != nil || got != "Source code ***, chạy ngay" {
		t.Fatalf("description = %q, %v", got, err)
	}
	tags := []string{" React ", "FUCK", "đồ ngu"}
	if err := normalizeTags(tags); err != nil || !slices.Equal(tags, []string{"react", "****", "** ***"}) {
		t.Fatalf("tags = %q, %v", tags, err)
	}
}

func TestFieldChecks_OrdinaryText_Unchanged(t *testing.T) {
	if got, _ := checkTitle("Template cho các shop"); got != "Template cho các shop" {
		t.Fatalf("title = %q", got)
	}
	tags := []string{"sql dml", "nude palette"}
	if err := normalizeTags(tags); err != nil || !slices.Equal(tags, []string{"sql dml", "nude palette"}) {
		t.Fatalf("tags = %q, %v", tags, err)
	}
}
