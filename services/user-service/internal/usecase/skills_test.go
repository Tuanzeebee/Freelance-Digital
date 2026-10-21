package usecase

import (
	"context"
	"errors"
	"sync"
	"testing"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
)

// ---- fake SkillRepository ----

type fakeSkillRepo struct {
	mu      sync.Mutex
	catalog map[uuid.UUID]entity.Skill
	links   map[uuid.UUID][]entity.ProfileSkill
}

func newFakeSkillRepo() *fakeSkillRepo {
	return &fakeSkillRepo{catalog: map[uuid.UUID]entity.Skill{}, links: map[uuid.UUID][]entity.ProfileSkill{}}
}

func (f *fakeSkillRepo) addSkill(slug string, active bool) uuid.UUID {
	f.mu.Lock()
	defer f.mu.Unlock()
	id, _ := uuid.NewV7()
	f.catalog[id] = entity.Skill{ID: id, Slug: slug, Name: slug, Category: "test", IsActive: active}
	return id
}

func (f *fakeSkillRepo) ListActive(_ context.Context) ([]entity.Skill, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	var out []entity.Skill
	for _, s := range f.catalog {
		if s.IsActive {
			out = append(out, s)
		}
	}
	return out, nil
}

func (f *fakeSkillRepo) GetActiveByIDs(_ context.Context, ids []uuid.UUID) ([]entity.Skill, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	var out []entity.Skill
	for _, id := range ids {
		if s, ok := f.catalog[id]; ok && s.IsActive {
			out = append(out, s)
		}
	}
	return out, nil
}

func (f *fakeSkillRepo) ReplaceProfileSkills(_ context.Context, profileID uuid.UUID, items []entity.ProfileSkill) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	cp := make([]entity.ProfileSkill, len(items))
	copy(cp, items)
	f.links[profileID] = cp
	return nil
}

func (f *fakeSkillRepo) ListByProfileIDs(_ context.Context, profileIDs []uuid.UUID) (map[uuid.UUID][]entity.ProfileSkill, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	out := map[uuid.UUID][]entity.ProfileSkill{}
	for _, id := range profileIDs {
		for _, ps := range f.links[id] {
			if s, ok := f.catalog[ps.SkillID]; ok {
				ps.Slug, ps.Name, ps.Category = s.Slug, s.Name, s.Category
			}
			out[id] = append(out[id], ps)
		}
	}
	return out, nil
}

// ---- spec test 3: client (non-freelancer) sets skills → 403 ----

func TestSetSkills_ClientRole_Forbidden(t *testing.T) {
	fx := newProfileFixture(t)
	p := fx.seed(t, "client-user", entity.VisibilityPublic)
	id := fx.skills.addSkill("react", true)

	_, err := fx.uc.SetSkills(context.Background(), p.ID, []string{"CLIENT"}, []SkillInput{{SkillID: id}})
	if !errors.Is(err, ErrFreelancerOnly) {
		t.Fatalf("err = %v, want ErrFreelancerOnly (403)", err)
	}
}

// ---- spec test 4: 21 skills → 400 ----

func TestSetSkills_TwentyOne_Rejected(t *testing.T) {
	fx := newProfileFixture(t)
	p := fx.seed(t, "many-skills", entity.VisibilityPublic)
	in := make([]SkillInput, 21)
	for i := range in {
		in[i] = SkillInput{SkillID: fx.skills.addSkill("s", true)}
	}

	_, err := fx.uc.SetSkills(context.Background(), p.ID, []string{"FREELANCER"}, in)
	if !errors.Is(err, ErrTooManySkills) {
		t.Fatalf("err = %v, want ErrTooManySkills (400, max 20)", err)
	}
}

// ---- spec test 5: unknown / inactive skill id → 400 SKILL_UNKNOWN ----

func TestSetSkills_UnknownSkill_Rejected(t *testing.T) {
	fx := newProfileFixture(t)
	p := fx.seed(t, "unknown-skill", entity.VisibilityPublic)
	ghost, _ := uuid.NewV7() // not in the catalog

	_, err := fx.uc.SetSkills(context.Background(), p.ID, []string{"FREELANCER"}, []SkillInput{{SkillID: ghost}})
	if !errors.Is(err, ErrSkillUnknown) {
		t.Fatalf("unknown id: err = %v, want ErrSkillUnknown", err)
	}

	inactive := fx.skills.addSkill("dead-skill", false)
	_, err = fx.uc.SetSkills(context.Background(), p.ID, []string{"FREELANCER"}, []SkillInput{{SkillID: inactive}})
	if !errors.Is(err, ErrSkillUnknown) {
		t.Fatalf("inactive id: err = %v, want ErrSkillUnknown", err)
	}
}

// ---- replace semantics + event ----

func TestSetSkills_ReplacesWholeSetAndPublishes(t *testing.T) {
	fx := newProfileFixture(t)
	p := fx.seed(t, "replacer", entity.VisibilityPublic)
	a := fx.skills.addSkill("golang", true)
	b := fx.skills.addSkill("solidity", true)
	c := fx.skills.addSkill("react", true)

	if _, err := fx.uc.SetSkills(context.Background(), p.ID, []string{"BOTH"}, []SkillInput{
		{SkillID: a, Level: entity.SkillExpert, Years: 5},
		{SkillID: b, Level: entity.SkillIntermediate},
		{SkillID: c},
	}); err != nil {
		t.Fatalf("first PUT: %v", err)
	}
	got, err := fx.uc.SetSkills(context.Background(), p.ID, []string{"BOTH"}, []SkillInput{{SkillID: b}})
	if err != nil {
		t.Fatalf("second PUT: %v", err)
	}
	if len(got) != 1 || got[0].SkillID != b {
		t.Fatalf("PUT must replace, got %+v", got)
	}
	if !fx.outbox.has("profile.skills_updated") {
		t.Error("profile.skills_updated must be published in the same tx")
	}

	own, err := fx.uc.GetOwn(context.Background(), p.ID)
	if err != nil {
		t.Fatalf("GetOwn: %v", err)
	}
	if len(own.Skills) != 1 || own.Skills[0].Slug != "solidity" {
		t.Errorf("GetOwn skills = %+v, want denormalized solidity only", own.Skills)
	}
}

func TestSetSkills_DuplicateIDs_Rejected(t *testing.T) {
	fx := newProfileFixture(t)
	p := fx.seed(t, "dup-skills", entity.VisibilityPublic)
	id := fx.skills.addSkill("golang", true)

	_, err := fx.uc.SetSkills(context.Background(), p.ID, []string{"FREELANCER"}, []SkillInput{{SkillID: id}, {SkillID: id}})
	if !errors.Is(err, ErrValidation) {
		t.Fatalf("err = %v, want ErrValidation (duplicate)", err)
	}
}

func TestGetPublic_IncludesSkills(t *testing.T) {
	fx := newProfileFixture(t)
	p := fx.seed(t, "skilled", entity.VisibilityPublic)
	id := fx.skills.addSkill("figma", true)
	if _, err := fx.uc.SetSkills(context.Background(), p.ID, []string{"FREELANCER"}, []SkillInput{{SkillID: id, Level: entity.SkillExpert}}); err != nil {
		t.Fatalf("seed skills: %v", err)
	}

	pub, err := fx.uc.GetPublic(context.Background(), "skilled", uuid.Nil)
	if err != nil {
		t.Fatalf("GetPublic: %v", err)
	}
	if len(pub.Skills) != 1 || pub.Skills[0].Slug != "figma" {
		t.Errorf("public skills = %+v, want figma (§4.2 public field)", pub.Skills)
	}
}

func TestSetSkills_EmitsMatchCardWithNames(t *testing.T) {
	fx := newProfileFixture(t)
	p := fx.seed(t, "carded", entity.VisibilityPublic)
	a := fx.skills.addSkill("golang", true)
	b := fx.skills.addSkill("solidity", true)

	if _, err := fx.uc.SetSkills(context.Background(), p.ID, []string{"FREELANCER"}, []SkillInput{{SkillID: a}, {SkillID: b}}); err != nil {
		t.Fatalf("SetSkills: %v", err)
	}
	if !fx.outbox.has("profile.skills_updated") {
		t.Error("profile.skills_updated must still be published")
	}
	c := fx.outbox.lastCard(t)
	sk, _ := c["skills"].([]any)
	if len(sk) != 2 || sk[0] != "golang" || sk[1] != "solidity" {
		t.Errorf("card skills = %v, want names [golang solidity] (not ids)", c["skills"])
	}
	if c["active"] != true {
		t.Errorf("public FREELANCER card must be active: %v", c)
	}
}
