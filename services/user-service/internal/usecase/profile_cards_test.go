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

// ADR-057: a page of proposals asks for up to 50 cards; they must come from one profile read,
// not one query per card.
func TestGetCards_ManyAccounts_LoadsProfilesInOneQuery(t *testing.T) {
	fx := newProfileFixture(t)
	ids := make([]uuid.UUID, 0, 5)
	for _, name := range []string{"n1-a", "n1-b", "n1-c", "n1-d", "n1-e"} {
		ids = append(ids, fx.seed(t, name, entity.VisibilityPublic).ID)
	}
	fx.profiles.reads = 0
	cards, err := fx.uc.GetCards(context.Background(), ids, uuid.Nil)
	if err != nil || len(cards) != 5 {
		t.Fatalf("cards = %d, %v; want 5", len(cards), err)
	}
	if fx.profiles.reads != 1 {
		t.Fatalf("profile reads = %d, want 1", fx.profiles.reads)
	}
}

func TestGetPublicProfiles_ManyAccounts_LoadsProfilesInOneQuery(t *testing.T) {
	fx := newProfileFixture(t)
	a := fx.seed(t, "n1-ref-a", entity.VisibilityPublic)
	b := fx.seed(t, "n1-ref-b", entity.VisibilityPublic)
	fx.profiles.reads = 0
	refs, err := fx.uc.GetPublicProfiles(context.Background(), []uuid.UUID{b.ID, a.ID})
	if err != nil || len(refs) != 2 || refs[0].AccountID != b.ID || refs[1].AccountID != a.ID {
		t.Fatalf("refs = %+v, %v; want b then a", refs, err)
	}
	if fx.profiles.reads != 1 {
		t.Fatalf("profile reads = %d, want 1", fx.profiles.reads)
	}
}
