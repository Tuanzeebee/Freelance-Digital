package usecase

import (
	"context"
	"errors"
	"testing"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
)

var admin = uuid.New()

// proposalReviewFixture: a freelancer whose profile holds one pending proposal.
func proposalReviewFixture(t *testing.T) (*profileFixture, *entity.Profile, uuid.UUID) {
	t.Helper()
	fx := newProfileFixture(t)
	p := fx.seed(t, "dev", entity.VisibilityPublic)
	fx.rbac.accountRoles[p.ID] = []string{"FREELANCER"}
	fx.skills.addSkill("react", true) // category "test"
	s, _, err := fx.uc.ProposeSkill(context.Background(), p.ID, freelancer, "Tailwnd CSS", "test")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := fx.uc.SetSkills(context.Background(), p.ID, freelancer, []SkillInput{{SkillID: s.ID, Level: "expert", Years: 3}}); err != nil {
		t.Fatal(err)
	}
	fx.outbox.events = nil
	return fx, p, s.ID
}

func countEvents(fx *profileFixture, key string) int {
	n := 0
	for _, e := range fx.outbox.events {
		if e.RoutingKey == key {
			n++
		}
	}
	return n
}

func TestReviewSkill_Approve_EmitsForUsers(t *testing.T) {
	fx, p, id := proposalReviewFixture(t)
	if err := fx.uc.ReviewSkill(context.Background(), admin, id, SkillReview{Action: "approve"}); err != nil {
		t.Fatal(err)
	}
	if fx.skills.catalog[id].Status != entity.SkillApproved {
		t.Fatalf("status %q", fx.skills.catalog[id].Status)
	}
	ev := lastEvent(t, fx, "profile.skills_updated")
	if ids, _ := ev["skill_ids"].([]any); len(ids) != 1 || ids[0] != id.String() || ev["account_id"] != p.ID.String() {
		t.Fatalf("skills_updated %v", ev)
	}
	card := lastEvent(t, fx, "profile.match_card")
	if skills, _ := card["skills"].([]any); len(skills) != 1 || skills[0] != "Tailwnd CSS" {
		t.Fatalf("match card skills %v", card["skills"])
	}
}

func TestReviewSkill_ApproveRename_UpdatesSlug(t *testing.T) {
	fx, _, id := proposalReviewFixture(t)
	if err := fx.uc.ReviewSkill(context.Background(), admin, id, SkillReview{Action: "approve", Name: "Tailwind CSS"}); err != nil {
		t.Fatal(err)
	}
	if s := fx.skills.catalog[id]; s.Name != "Tailwind CSS" || s.Slug != "tailwindcss" {
		t.Fatalf("row %+v", s)
	}
}

func TestReviewSkill_ApproveRename_SlugClash_Validation(t *testing.T) {
	fx, _, id := proposalReviewFixture(t)
	if err := fx.uc.ReviewSkill(context.Background(), admin, id, SkillReview{Action: "approve", Name: "React"}); !errors.Is(err, ErrValidation) {
		t.Fatalf("err = %v, want ErrValidation (use merge instead)", err)
	}
	if fx.skills.catalog[id].Status != entity.SkillPending {
		t.Fatal("a refused review must leave the proposal pending")
	}
}

func TestReviewSkill_ApproveUnknownCategory_Validation(t *testing.T) {
	fx, _, id := proposalReviewFixture(t)
	if err := fx.uc.ReviewSkill(context.Background(), admin, id, SkillReview{Action: "approve", Category: "cooking"}); !errors.Is(err, ErrValidation) {
		t.Fatalf("err = %v, want ErrValidation", err)
	}
}

func TestReviewSkill_ApproveIntoOther_Allowed(t *testing.T) {
	fx, _, id := proposalReviewFixture(t)
	if err := fx.uc.ReviewSkill(context.Background(), admin, id, SkillReview{Action: "approve", Category: entity.SkillCategoryOther}); err != nil {
		t.Fatalf("ReviewSkill: %v", err)
	}
	if got := fx.skills.catalog[id]; got.Status != entity.SkillApproved || got.Category != entity.SkillCategoryOther {
		t.Fatalf("row %+v", got)
	}
}

func TestReviewSkill_Merge_IntoSkillTheProfileHas_OneRow(t *testing.T) {
	fx, p, id := proposalReviewFixture(t)
	target := fx.skills.addSkill("tailwindcss-approved", true)
	// The profile already holds the target at beginner/1 next to the proposal at expert/3.
	if _, err := fx.uc.SetSkills(context.Background(), p.ID, freelancer, []SkillInput{{SkillID: id, Level: "expert", Years: 3}, {SkillID: target, Level: "beginner", Years: 1}}); err != nil {
		t.Fatal(err)
	}
	if err := fx.uc.ReviewSkill(context.Background(), admin, id, SkillReview{Action: "merge", MergeInto: &target}); err != nil {
		t.Fatal(err)
	}
	links := fx.skills.links[p.ID]
	if len(links) != 1 || links[0].SkillID != target || links[0].Level != "beginner" {
		t.Fatalf("links %+v, want one target row with its own level", links)
	}
	if fx.skills.catalog[id].Status != entity.SkillRejected {
		t.Fatalf("merged proposal status %q", fx.skills.catalog[id].Status)
	}
}

func TestReviewSkill_Merge_MovesOtherProfiles(t *testing.T) {
	fx, p, id := proposalReviewFixture(t)
	target := fx.skills.addSkill("tailwind", true)
	if err := fx.uc.ReviewSkill(context.Background(), admin, id, SkillReview{Action: "merge", MergeInto: &target}); err != nil {
		t.Fatal(err)
	}
	links := fx.skills.links[p.ID]
	if len(links) != 1 || links[0].SkillID != target || links[0].Level != "expert" || links[0].Years != 3 {
		t.Fatalf("links %+v, want the proposal row moved to the target", links)
	}
}

func TestReviewSkill_Merge_TargetPending_Unknown(t *testing.T) {
	fx, _, id := proposalReviewFixture(t)
	other := fx.skills.addSkillStatus("other", true, entity.SkillPending)
	if err := fx.uc.ReviewSkill(context.Background(), admin, id, SkillReview{Action: "merge", MergeInto: &other}); !errors.Is(err, ErrSkillUnknown) {
		t.Fatalf("err = %v, want ErrSkillUnknown", err)
	}
	if err := fx.uc.ReviewSkill(context.Background(), admin, id, SkillReview{Action: "merge"}); !errors.Is(err, ErrValidation) {
		t.Fatalf("merge without a target err = %v, want ErrValidation", err)
	}
	if err := fx.uc.ReviewSkill(context.Background(), admin, id, SkillReview{Action: "merge", MergeInto: &id}); !errors.Is(err, ErrSkillUnknown) {
		t.Fatalf("merge into itself err = %v, want ErrSkillUnknown", err)
	}
}

func TestReviewSkill_Reject_OnlySkill_CompletenessFalse(t *testing.T) {
	fx, p, id := proposalReviewFixture(t)
	fx.profiles.byID[p.ID].Bio, fx.profiles.byID[p.ID].Headline = "bio", "headline"
	if err := fx.uc.ReviewSkill(context.Background(), admin, id, SkillReview{Action: "reject"}); err != nil {
		t.Fatal(err)
	}
	if len(fx.skills.links[p.ID]) != 0 {
		t.Fatalf("links %+v, want none", fx.skills.links[p.ID])
	}
	if ev := lastEvent(t, fx, "profile.completeness"); ev["complete"] != false {
		t.Fatalf("completeness %v, want false", ev)
	}
}

func TestReviewSkill_Reject_IncompleteProfile_NoCompletenessEvent(t *testing.T) {
	fx, _, id := proposalReviewFixture(t) // no bio/headline: it was never complete
	if err := fx.uc.ReviewSkill(context.Background(), admin, id, SkillReview{Action: "reject"}); err != nil {
		t.Fatal(err)
	}
	if n := countEvents(fx, "profile.completeness"); n != 0 {
		t.Fatalf("%d completeness events, want 0", n)
	}
}

func TestReviewSkill_NotPending_Conflict(t *testing.T) {
	fx, _, id := proposalReviewFixture(t)
	if err := fx.uc.ReviewSkill(context.Background(), admin, id, SkillReview{Action: "approve"}); err != nil {
		t.Fatal(err)
	}
	if err := fx.uc.ReviewSkill(context.Background(), admin, id, SkillReview{Action: "reject"}); !errors.Is(err, ErrSkillNotPending) {
		t.Fatalf("err = %v, want ErrSkillNotPending", err)
	}
}

func TestReviewSkill_BadAction_Validation(t *testing.T) {
	fx, _, id := proposalReviewFixture(t)
	if err := fx.uc.ReviewSkill(context.Background(), admin, id, SkillReview{Action: "delete"}); !errors.Is(err, ErrValidation) {
		t.Fatalf("err = %v, want ErrValidation", err)
	}
	if err := fx.uc.ReviewSkill(context.Background(), admin, uuid.New(), SkillReview{Action: "approve"}); !errors.Is(err, ErrSkillUnknown) {
		t.Fatalf("missing id err = %v, want ErrSkillUnknown", err)
	}
}

func TestSkillProposals_ListsPending(t *testing.T) {
	fx, _, id := proposalReviewFixture(t)
	got, err := fx.uc.SkillProposals(context.Background(), 50)
	if err != nil || len(got) != 1 || got[0].ID != id || got[0].UsedBy != 1 {
		t.Fatalf("queue %+v, %v", got, err)
	}
}
