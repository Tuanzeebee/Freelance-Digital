package usecase

import (
	"slices"
	"testing"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
)

func TestMatchInput_SkillOrderAndCase_SameHash(t *testing.T) {
	a := &entity.Job{Title: "T", Description: "D", Skills: []string{"React", "go"}, Visibility: "public"}
	b := &entity.Job{Title: "T", Description: "D", Skills: []string{"GO", "react", "react"}, Visibility: "public"}
	if matchInputOf(a).Hash() != matchInputOf(b).Hash() {
		t.Fatal("hash differs for the same skills in another order or case")
	}
	if got := matchInputOf(b).Skills; !slices.Equal(got, []string{"go", "react"}) {
		t.Fatalf("skills = %v, want [go react]", got)
	}
	if !slices.Equal(b.Skills, []string{"GO", "react", "react"}) {
		t.Fatalf("job skills mutated: %v", b.Skills)
	}
}

func TestMatchInput_BudgetDeadlineCategoryLevel_SameHash(t *testing.T) {
	a := &entity.Job{Title: "T", Description: "D", Skills: []string{"go"}, Visibility: "public",
		BudgetMaxVND: 1_000_000, Deadline: "2026-12-01", Category: "web", Level: "junior"}
	b := *a
	b.BudgetMaxVND, b.Deadline, b.Category, b.Level = 9_000_000, "2027-01-01", "design", "senior"
	if matchInputOf(a).Hash() != matchInputOf(&b).Hash() {
		t.Fatal("fields the ranker does not read changed the hash")
	}
}

func TestMatchInput_SkillAdded_NewHash(t *testing.T) {
	a := &entity.Job{Title: "T", Description: "D", Skills: []string{"go"}, Visibility: "public"}
	b := *a
	b.Skills = []string{"go", "react"}
	if matchInputOf(a).Hash() == matchInputOf(&b).Hash() {
		t.Fatal("adding a skill kept the hash")
	}
}

func TestMatchInput_NDA_UsesSummaryNotDescription(t *testing.T) {
	j := &entity.Job{Title: "T", Description: "SECRET", Summary: "public bit", Visibility: "nda"}
	m := matchInputOf(j)
	if m.Description != "public bit" || m.TopK != 10 {
		t.Fatalf("got %+v", m)
	}
	pub := &entity.Job{Title: "T", Description: "D", Summary: "S", Visibility: "public"}
	if matchInputOf(pub).Description != "D" {
		t.Fatal("public job must send its description")
	}
}
