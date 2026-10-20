package usecase

import (
	"reflect"
	"slices"
	"testing"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
)

// Which edits of an open job count, and which ask the applicants to reconfirm (spec 2026-10-20-dot1 D12).

func revBase() *entity.Job {
	return &entity.Job{Title: "Landing page", Category: "design", ProjectType: "one_time", Level: "intermediate",
		Skills: []string{"figma", "ui"}, Description: "Old description", Deliverables: []string{"Figma file"},
		TargetAudience: "Shops", BudgetType: "range", BudgetMinVND: 1_000_000, BudgetMaxVND: 2_000_000,
		DurationDays: 14, Deadline: "2030-01-31", Summary: ""}
}

func TestJobChanges_SkillsReorder_NoChange(t *testing.T) {
	next := revBase()
	next.Skills = []string{"ui", "figma"}
	if changed, important := jobChanges(revBase(), next); len(changed) != 0 || important {
		t.Fatalf("changed = %v, important %v; want nothing", changed, important)
	}
}

func TestJobChanges_EmptyAndNilLists_NoChange(t *testing.T) {
	old, next := revBase(), revBase()
	old.Deliverables, next.Deliverables = []string{}, nil
	if changed, _ := jobChanges(old, next); len(changed) != 0 {
		t.Fatalf("changed = %v, want nothing", changed)
	}
}

func TestJobChanges_BudgetDecrease_Important(t *testing.T) {
	next := revBase()
	next.BudgetMaxVND = 1_500_000
	changed, important := jobChanges(revBase(), next)
	want := map[string][2]any{"budget_max_vnd": {int64(2_000_000), int64(1_500_000)}}
	if !reflect.DeepEqual(changed, want) || !important {
		t.Fatalf("changed = %v, important %v; want %v, true", changed, important, want)
	}
}

func TestJobChanges_TitleOnly_NotImportant(t *testing.T) {
	next := revBase()
	next.Title = "Landing page v2"
	changed, important := jobChanges(revBase(), next)
	if !reflect.DeepEqual(changed, map[string][2]any{"title": {"Landing page", "Landing page v2"}}) || important {
		t.Fatalf("changed = %v, important %v", changed, important)
	}
}

func TestJobChanges_Deadline_Important(t *testing.T) {
	next := revBase()
	next.Deadline = "2030-02-15"
	changed, important := jobChanges(revBase(), next)
	if !reflect.DeepEqual(changed, map[string][2]any{"deadline": {"2030-01-31", "2030-02-15"}}) || !important {
		t.Fatalf("changed = %v, important %v", changed, important)
	}
}

func TestJobChanges_SkillAdded_ImportantWithBothLists(t *testing.T) {
	next := revBase()
	next.Skills = []string{"figma", "ui", "webflow"}
	changed, important := jobChanges(revBase(), next)
	want := map[string][2]any{"skills": {[]string{"figma", "ui"}, []string{"figma", "ui", "webflow"}}}
	if !reflect.DeepEqual(changed, want) || !important {
		t.Fatalf("changed = %v, important %v; want %v", changed, important, want)
	}
}

func TestJobChanges_OnlyTrackedFields(t *testing.T) {
	if len(trackedFields) != 15 {
		t.Fatalf("tracked fields = %d, want the 15 of D12", len(trackedFields))
	}
	for f := range importantFields {
		if !slices.Contains(trackedFields, f) {
			t.Fatalf("important field %q is not tracked", f)
		}
	}
	// every tracked field reads a value, so a typo in fieldValue cannot hide an edit
	for _, f := range trackedFields {
		if fieldValue(revBase(), f) == nil {
			t.Fatalf("fieldValue(%q) = nil", f)
		}
	}
}
