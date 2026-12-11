package usecase

import (
	"slices"
	"testing"
)

func TestTidy_OffensiveWords_MaskedInShownFields(t *testing.T) {
	in := tidy(JobInput{
		Title: " Logo đéo đẹp ", Description: "làm như cặc", TargetAudience: "đồ ngu", Summary: "vcl",
		Skills: []string{"Figma", "fuck"}, Deliverables: []string{"file đm", "PNG"},
	})
	want := JobInput{
		Title: "Logo *** đẹp", Description: "làm như ***", TargetAudience: "** ***", Summary: "***",
		Skills: []string{"Figma", "****"}, Deliverables: []string{"file **", "PNG"}, Visibility: visPublic,
	}
	if in.Title != want.Title || in.Description != want.Description || in.TargetAudience != want.TargetAudience ||
		in.Summary != want.Summary || !slices.Equal(in.Skills, want.Skills) || !slices.Equal(in.Deliverables, want.Deliverables) {
		t.Fatalf("tidy = %+v, want %+v", in, want)
	}
}

func TestTidy_OrdinaryText_Unchanged(t *testing.T) {
	in := JobInput{Title: "Thiết kế logo cho các shop", Description: "Đeo kính, bố mẹ, cao lớn", Skills: []string{"SQL DML"}}
	got := tidy(in)
	if got.Title != in.Title || got.Description != in.Description || !slices.Equal(got.Skills, in.Skills) {
		t.Fatalf("tidy changed ordinary text: %+v", got)
	}
}

// The title in the owner's report (11/12/2026): listed words run together with no space.
func TestTidy_GluedOffensiveWords_Masked(t *testing.T) {
	in := tidy(JobInput{Title: "cặccặccặccặccặccặc", Description: "cặccặccặc cặccặc"})
	if in.Title != "******************" || in.Description != "********* ******" {
		t.Fatalf("tidy = %q / %q", in.Title, in.Description)
	}
}
