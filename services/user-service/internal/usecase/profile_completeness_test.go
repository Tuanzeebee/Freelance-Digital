package usecase

import (
	"context"
	"encoding/json"
	"testing"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
)

func (f *fakeOutboxRepo) count(key string) int {
	n := 0
	for _, e := range f.events {
		if e.RoutingKey == key {
			n++
		}
	}
	return n
}

func (f *fakeOutboxRepo) lastComplete(t *testing.T) bool {
	t.Helper()
	for i := len(f.events) - 1; i >= 0; i-- {
		if f.events[i].RoutingKey == "profile.completeness" {
			var p struct {
				Complete *bool `json:"complete"`
			}
			if err := json.Unmarshal(f.events[i].Payload, &p); err != nil || p.Complete == nil {
				t.Fatalf("payload %s", f.events[i].Payload)
			}
			return *p.Complete
		}
	}
	t.Fatal("no profile.completeness event")
	return false
}

func TestProfileComplete_AllThree_True(t *testing.T) {
	if !ProfileComplete("Tôi là designer", "UI designer", 1) {
		t.Fatal("bio + headline + 1 skill is complete (D8)")
	}
}

func TestProfileComplete_NoSkill_False(t *testing.T) {
	if ProfileComplete("bio", "headline", 0) || ProfileComplete("  ", "headline", 2) || ProfileComplete("bio", "", 2) {
		t.Fatal("a missing or blank field is not complete")
	}
}

func TestProfileUsecase_Update_BecomesComplete_EmitsOnce(t *testing.T) {
	fx := newProfileFixture(t)
	p := fx.seed(t, "carol", entity.VisibilityPublic)
	skill := fx.skills.addSkill("figma", true)
	roles := []string{"FREELANCER"}
	ctx := context.Background()

	if _, err := fx.uc.SetSkills(ctx, p.ID, roles, []SkillInput{{SkillID: skill}}); err != nil {
		t.Fatal(err)
	}
	if fx.outbox.count("profile.completeness") != 0 {
		t.Fatal("skills alone do not complete the profile")
	}
	if _, err := fx.uc.UpdateOwn(ctx, p.ID, roles, UpdateProfileInput{Bio: strp("Thiết kế UI 5 năm"), Headline: strp("UI designer")}); err != nil {
		t.Fatal(err)
	}
	if fx.outbox.count("profile.completeness") != 1 || !fx.outbox.lastComplete(t) {
		t.Fatalf("want one complete=true event, got %d", fx.outbox.count("profile.completeness"))
	}
	// Removing every skill makes it incomplete again.
	if _, err := fx.uc.SetSkills(ctx, p.ID, roles, nil); err != nil {
		t.Fatal(err)
	}
	if fx.outbox.count("profile.completeness") != 2 || fx.outbox.lastComplete(t) {
		t.Fatal("want a complete=false event after skills were cleared")
	}
}

func TestProfileUsecase_Update_StillComplete_NoEvent(t *testing.T) {
	fx := newProfileFixture(t)
	p := fx.seed(t, "dave", entity.VisibilityPublic)
	skill := fx.skills.addSkill("go", true)
	roles := []string{"FREELANCER"}
	ctx := context.Background()
	_, _ = fx.uc.UpdateOwn(ctx, p.ID, roles, UpdateProfileInput{Bio: strp("bio"), Headline: strp("headline")})
	_, _ = fx.uc.SetSkills(ctx, p.ID, roles, []SkillInput{{SkillID: skill}})
	before := fx.outbox.count("profile.completeness")
	if _, err := fx.uc.UpdateOwn(ctx, p.ID, roles, UpdateProfileInput{Bio: strp("bio mới")}); err != nil {
		t.Fatal(err)
	}
	if fx.outbox.count("profile.completeness") != before {
		t.Fatal("still complete: no new event")
	}
}
