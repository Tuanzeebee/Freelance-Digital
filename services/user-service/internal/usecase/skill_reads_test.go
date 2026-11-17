package usecase

import (
	"context"
	"encoding/json"
	"errors"
	"testing"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
)

// One approved and one pending skill on a public freelancer profile.
func pendingFixture(t *testing.T) (*profileFixture, *entity.Profile, uuid.UUID, uuid.UUID) {
	t.Helper()
	fx := newProfileFixture(t)
	p := fx.seed(t, "dev", entity.VisibilityPublic)
	approved := fx.skills.addSkill("react", true)
	pending := fx.skills.addSkillStatus("tailwindcss", true, entity.SkillPending)
	if _, err := fx.uc.SetSkills(context.Background(), p.ID, freelancer, []SkillInput{{SkillID: approved}, {SkillID: pending}}); err != nil {
		t.Fatal(err)
	}
	return fx, p, approved, pending
}

func lastEvent(t *testing.T, fx *profileFixture, key string) map[string]any {
	t.Helper()
	for i := len(fx.outbox.events) - 1; i >= 0; i-- {
		if fx.outbox.events[i].RoutingKey == key {
			var m map[string]any
			if err := json.Unmarshal(fx.outbox.events[i].Payload, &m); err != nil {
				t.Fatal(err)
			}
			return m
		}
	}
	t.Fatalf("no %s event", key)
	return nil
}

func TestSetSkills_OthersPendingSkill_Allowed(t *testing.T) {
	fx := newProfileFixture(t)
	p := fx.seed(t, "dev", entity.VisibilityPublic)
	someone := uuid.New()
	pending := fx.skills.addSkillStatus("tailwindcss", true, entity.SkillPending)
	s := fx.skills.catalog[pending]
	s.ProposedBy = &someone
	fx.skills.catalog[pending] = s
	if _, err := fx.uc.SetSkills(context.Background(), p.ID, freelancer, []SkillInput{{SkillID: pending}}); err != nil {
		t.Fatalf("err = %v, want nil (a shared proposal)", err)
	}
}

func TestSetSkills_RejectedSkill_Unknown(t *testing.T) {
	fx := newProfileFixture(t)
	p := fx.seed(t, "dev", entity.VisibilityPublic)
	rejected := fx.skills.addSkillStatus("tailwindcss", true, entity.SkillRejected)
	if _, err := fx.uc.SetSkills(context.Background(), p.ID, freelancer, []SkillInput{{SkillID: rejected}}); !errors.Is(err, ErrSkillUnknown) {
		t.Fatalf("err = %v, want ErrSkillUnknown", err)
	}
}

func TestGetOwn_ShowsPendingWithStatus(t *testing.T) {
	fx, p, _, pending := pendingFixture(t)
	own, err := fx.uc.GetOwn(context.Background(), p.ID)
	if err != nil {
		t.Fatal(err)
	}
	found := false
	for _, s := range own.Skills {
		if s.SkillID == pending {
			found = s.Status == entity.SkillPending
		}
	}
	if len(own.Skills) != 2 || !found {
		t.Fatalf("own skills %+v, want both with the pending one marked", own.Skills)
	}
}

func TestGetPublic_OtherViewer_HidesPending(t *testing.T) {
	fx, p, approved, _ := pendingFixture(t)
	pub, err := fx.uc.GetPublic(context.Background(), p.Username, uuid.New())
	if err != nil {
		t.Fatal(err)
	}
	if len(pub.Skills) != 1 || pub.Skills[0].SkillID != approved {
		t.Fatalf("public skills %+v, want only the approved one", pub.Skills)
	}
}

func TestGetPublic_Owner_ShowsPending(t *testing.T) {
	fx, p, _, _ := pendingFixture(t)
	pub, err := fx.uc.GetPublic(context.Background(), p.Username, p.ID)
	if err != nil {
		t.Fatal(err)
	}
	if len(pub.Skills) != 2 {
		t.Fatalf("owner view %+v, want both", pub.Skills)
	}
}

func TestGetCards_HidesPending(t *testing.T) {
	fx, p, _, _ := pendingFixture(t)
	cards, err := fx.uc.GetCards(context.Background(), []uuid.UUID{p.ID}, uuid.New())
	if err != nil || len(cards) != 1 {
		t.Fatalf("cards %+v, %v", cards, err)
	}
	if len(cards[0].Skills) != 1 || cards[0].Skills[0] != "react" {
		t.Fatalf("card skills %v, want [react]", cards[0].Skills)
	}
}

func TestListSkillsByProfiles_HidesPending(t *testing.T) {
	fx, p, approved, _ := pendingFixture(t)
	got, err := fx.uc.ListSkillsByProfiles(context.Background(), []uuid.UUID{p.ID})
	if err != nil {
		t.Fatal(err)
	}
	if len(got[p.ID]) != 1 || got[p.ID][0].SkillID != approved {
		t.Fatalf("matching skills %+v, want only the approved one", got[p.ID])
	}
}

func TestMatchCard_HidesPending(t *testing.T) {
	fx, _, _, _ := pendingFixture(t)
	card := lastEvent(t, fx, "profile.match_card")
	skills, _ := card["skills"].([]any)
	if len(skills) != 1 || skills[0] != "react" {
		t.Fatalf("match card skills %v, want [react]", card["skills"])
	}
}

func TestSkillsUpdatedEvent_ApprovedIdsOnly(t *testing.T) {
	fx, _, approved, _ := pendingFixture(t)
	ev := lastEvent(t, fx, "profile.skills_updated")
	ids, _ := ev["skill_ids"].([]any)
	if len(ids) != 1 || ids[0] != approved.String() {
		t.Fatalf("skill_ids %v, want [%s]", ev["skill_ids"], approved)
	}
}

func TestCompleteness_PendingSkillCounts(t *testing.T) {
	fx := newProfileFixture(t)
	p := fx.seed(t, "dev", entity.VisibilityPublic)
	fx.profiles.byID[p.ID].Bio, fx.profiles.byID[p.ID].Headline = "bio", "headline"
	pending := fx.skills.addSkillStatus("tailwindcss", true, entity.SkillPending)
	if _, err := fx.uc.SetSkills(context.Background(), p.ID, freelancer, []SkillInput{{SkillID: pending}}); err != nil {
		t.Fatal(err)
	}
	if ev := lastEvent(t, fx, "profile.completeness"); ev["complete"] != true {
		t.Fatalf("completeness %v, want true with only a pending skill", ev)
	}
}
