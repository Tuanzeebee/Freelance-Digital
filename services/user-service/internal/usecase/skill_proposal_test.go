package usecase

import (
	"context"
	"errors"
	"strings"
	"sync"
	"testing"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
)

var freelancer = []string{"FREELANCER"}

func TestSkillSlug_FoldsVariants(t *testing.T) {
	for in, want := range map[string]string{
		"React.js":     "reactjs",
		"ReactJS":      "reactjs",
		" react  js ":  "reactjs",
		"Tiếng Việt":   "tiengviet",
		"Đồ hoạ 3D":    "dohoa3d",
		"C#":           "c#",
		"C++":          "c++",
		"Node.js/Deno": "nodejsdeno",
	} {
		if got := SkillSlug(in); got != want {
			t.Errorf("SkillSlug(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestCleanSkillName_Rejects(t *testing.T) {
	for _, bad := range []string{"a", "  b ", strings.Repeat("x", 41), "<script>", "a;b", "...", ""} {
		if _, err := CleanSkillName(bad); !errors.Is(err, ErrValidation) {
			t.Errorf("CleanSkillName(%q) err = %v, want ErrValidation", bad, err)
		}
	}
	got, err := CleanSkillName("  Tailwind   CSS ")
	if err != nil || got != "Tailwind CSS" {
		t.Fatalf("CleanSkillName = %q, %v", got, err)
	}
	if got, err := CleanSkillName("Đồ hoạ 3D"); err != nil || got != "Đồ hoạ 3D" {
		t.Fatalf("Vietnamese name = %q, %v", got, err)
	}
}

func TestProposeSkill_New_CreatesPending(t *testing.T) {
	fx := newProfileFixture(t)
	p := fx.seed(t, "dev", entity.VisibilityPublic)
	fx.skills.addSkill("react", true) // category "test" exists
	s, created, err := fx.uc.ProposeSkill(context.Background(), p.ID, freelancer, " Tailwind  CSS ", "test")
	if err != nil || !created {
		t.Fatalf("ProposeSkill = %+v, %v, %v", s, created, err)
	}
	if s.Status != entity.SkillPending || s.Name != "Tailwind CSS" || s.Slug != "tailwindcss" || s.ProposedBy == nil || *s.ProposedBy != p.ID {
		t.Fatalf("row %+v", s)
	}
}

func TestProposeSkill_MatchesApproved_ReturnsIt(t *testing.T) {
	fx := newProfileFixture(t)
	p := fx.seed(t, "dev", entity.VisibilityPublic)
	id := fx.skills.addSkill("reactjs", true)
	s, created, err := fx.uc.ProposeSkill(context.Background(), p.ID, freelancer, "React.js", "test")
	if err != nil || created || s.ID != id || s.Status != entity.SkillApproved {
		t.Fatalf("got %+v created=%v err=%v; want the approved row", s, created, err)
	}
}

func TestProposeSkill_MatchesPending_SharesIt(t *testing.T) {
	fx := newProfileFixture(t)
	a := fx.seed(t, "a", entity.VisibilityPublic)
	b := fx.seed(t, "b", entity.VisibilityPublic)
	fx.skills.addSkill("react", true)
	first, _, err := fx.uc.ProposeSkill(context.Background(), a.ID, freelancer, "Tailwind CSS", "test")
	if err != nil {
		t.Fatal(err)
	}
	second, created, err := fx.uc.ProposeSkill(context.Background(), b.ID, freelancer, "tailwind css", "test")
	if err != nil || created || second.ID != first.ID {
		t.Fatalf("second = %+v created=%v err=%v; want the shared proposal", second, created, err)
	}
	if n, _ := fx.skills.CountPendingBy(context.Background(), b.ID); n != 0 {
		t.Fatalf("b owns %d proposals, want 0 (shared, not counted)", n)
	}
}

func TestProposeSkill_RejectedSlug_Unknown(t *testing.T) {
	fx := newProfileFixture(t)
	p := fx.seed(t, "dev", entity.VisibilityPublic)
	fx.skills.addSkill("react", true)
	fx.skills.addSkillStatus("tailwindcss", true, entity.SkillRejected)
	if _, _, err := fx.uc.ProposeSkill(context.Background(), p.ID, freelancer, "Tailwind CSS", "test"); !errors.Is(err, ErrSkillUnknown) {
		t.Fatalf("err = %v, want ErrSkillUnknown", err)
	}
}

func TestProposeSkill_InactiveSlug_Unknown(t *testing.T) {
	fx := newProfileFixture(t)
	p := fx.seed(t, "dev", entity.VisibilityPublic)
	fx.skills.addSkill("react", true)
	fx.skills.addSkill("jquery", false)
	if _, _, err := fx.uc.ProposeSkill(context.Background(), p.ID, freelancer, "jQuery", "test"); !errors.Is(err, ErrSkillUnknown) {
		t.Fatalf("err = %v, want ErrSkillUnknown", err)
	}
}

func TestProposeSkill_SixthPending_Limit(t *testing.T) {
	fx := newProfileFixture(t)
	p := fx.seed(t, "dev", entity.VisibilityPublic)
	fx.skills.addSkill("react", true)
	for _, n := range []string{"Alpha", "Bravo", "Charlie", "Delta", "Echo"} {
		if _, _, err := fx.uc.ProposeSkill(context.Background(), p.ID, freelancer, n, "test"); err != nil {
			t.Fatalf("%s: %v", n, err)
		}
	}
	if _, _, err := fx.uc.ProposeSkill(context.Background(), p.ID, freelancer, "Foxtrot", "test"); !errors.Is(err, ErrSkillProposalLimit) {
		t.Fatalf("err = %v, want ErrSkillProposalLimit", err)
	}
	// A name that resolves to an existing skill is not a new proposal, so the limit does not apply.
	if _, _, err := fx.uc.ProposeSkill(context.Background(), p.ID, freelancer, "React", "test"); err != nil {
		t.Fatalf("existing skill at the limit: %v", err)
	}
}

func TestProposeSkill_UnknownCategory_Validation(t *testing.T) {
	fx := newProfileFixture(t)
	p := fx.seed(t, "dev", entity.VisibilityPublic)
	fx.skills.addSkill("react", true)
	if _, _, err := fx.uc.ProposeSkill(context.Background(), p.ID, freelancer, "Tailwind CSS", "cooking"); !errors.Is(err, ErrValidation) {
		t.Fatalf("err = %v, want ErrValidation", err)
	}
}

func TestProposeSkill_OtherCategory_CreatesPending(t *testing.T) {
	// "other" is accepted before any approved skill uses it: it is where a proposal with no fitting category goes.
	fx := newProfileFixture(t)
	p := fx.seed(t, "dev", entity.VisibilityPublic)
	fx.skills.addSkill("react", true)
	s, created, err := fx.uc.ProposeSkill(context.Background(), p.ID, freelancer, "Kế toán thuế", entity.SkillCategoryOther)
	if err != nil || !created || s.Category != entity.SkillCategoryOther {
		t.Fatalf("ProposeSkill = %+v, %v, %v", s, created, err)
	}
}

func TestProposeSkill_Client_FreelancerOnly(t *testing.T) {
	fx := newProfileFixture(t)
	p := fx.seed(t, "dev", entity.VisibilityPublic)
	fx.skills.addSkill("react", true)
	if _, _, err := fx.uc.ProposeSkill(context.Background(), p.ID, []string{"CLIENT"}, "Tailwind CSS", "test"); !errors.Is(err, ErrFreelancerOnly) {
		t.Fatalf("err = %v, want ErrFreelancerOnly", err)
	}
}

func TestProposeSkill_ConcurrentSameSlug_OneRow(t *testing.T) {
	fx := newProfileFixture(t)
	a := fx.seed(t, "a", entity.VisibilityPublic)
	b := fx.seed(t, "b", entity.VisibilityPublic)
	fx.skills.addSkill("react", true)
	var wg sync.WaitGroup
	ids := make([]string, 2)
	errs := make([]error, 2)
	for i, who := range []*entity.Profile{a, b} {
		wg.Add(1)
		go func(i int, p *entity.Profile) {
			defer wg.Done()
			s, _, err := fx.uc.ProposeSkill(context.Background(), p.ID, freelancer, "Tailwind CSS", "test")
			ids[i], errs[i] = s.ID.String(), err
		}(i, who)
	}
	wg.Wait()
	if errs[0] != nil || errs[1] != nil || ids[0] != ids[1] {
		t.Fatalf("ids %v errs %v; want one shared row", ids, errs)
	}
}
