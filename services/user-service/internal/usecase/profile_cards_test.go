package usecase

import (
	"context"
	"testing"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
)

// Profile cards by account id (spec 2026-10-20-dot1 D5): the same visibility rule as
// GET /profiles/:username, request order kept, unknown and repeated ids dropped.

func TestGetCards_PublicAndUnlisted_ReturnedInRequestOrder(t *testing.T) {
	fx := newProfileFixture(t)
	a := fx.seed(t, "card-a", entity.VisibilityPublic)
	b := fx.seed(t, "card-b", entity.VisibilityUnlisted)
	a.DisplayName, a.Headline, a.RatingAvg, a.RatingCount = "Anh A", "Go developer", "4.50", 2
	if err := fx.profiles.Update(context.Background(), a); err != nil {
		t.Fatal(err)
	}
	skill := fx.skills.addSkill("golang", true)
	if _, err := fx.uc.SetSkills(context.Background(), a.ID, []string{"FREELANCER"}, []SkillInput{{SkillID: skill}}); err != nil {
		t.Fatal(err)
	}
	cards, err := fx.uc.GetCards(context.Background(), []uuid.UUID{b.ID, a.ID}, uuid.Nil)
	if err != nil {
		t.Fatal(err)
	}
	if len(cards) != 2 || cards[0].AccountID != b.ID || cards[1].AccountID != a.ID {
		t.Fatalf("cards = %+v, want b then a", cards)
	}
	got := cards[1]
	if got.Username != "card-a" || got.DisplayName != "Anh A" || got.Headline != "Go developer" || got.RatingAvg != "4.50" ||
		got.RatingCount != 2 || len(got.Skills) != 1 || got.Skills[0] != "golang" {
		t.Fatalf("card a = %+v", got)
	}
	if cards[0].Skills == nil {
		t.Fatalf("skills of a card without skills = nil, want []")
	}
}

func TestProfileCards_PrivateSkippedUnlessOwner(t *testing.T) {
	fx := newProfileFixture(t)
	c := fx.seed(t, "card-private", entity.VisibilityPrivate)
	stranger, _ := uuid.NewV7()
	cards, err := fx.uc.GetCards(context.Background(), []uuid.UUID{c.ID}, stranger)
	if err != nil || len(cards) != 0 {
		t.Fatalf("stranger cards = %+v, %v; want none", cards, err)
	}
	cards, err = fx.uc.GetCards(context.Background(), []uuid.UUID{c.ID}, c.ID)
	if err != nil || len(cards) != 1 || cards[0].Username != "card-private" {
		t.Fatalf("owner cards = %+v, %v; want their own card", cards, err)
	}
}

func TestGetCards_UnknownAndDuplicateIDs_Skipped(t *testing.T) {
	fx := newProfileFixture(t)
	a := fx.seed(t, "card-dup", entity.VisibilityPublic)
	ghost, _ := uuid.NewV7()
	cards, err := fx.uc.GetCards(context.Background(), []uuid.UUID{a.ID, a.ID, ghost}, uuid.Nil)
	if err != nil || len(cards) != 1 || cards[0].AccountID != a.ID {
		t.Fatalf("cards = %+v, %v; want just a", cards, err)
	}
}
