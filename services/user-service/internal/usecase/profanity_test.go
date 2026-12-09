package usecase

import (
	"context"
	"errors"
	"testing"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
)

func TestUpdateOwn_OffensiveWords_StoredMasked(t *testing.T) {
	fx := newProfileFixture(t)
	p := fx.seed(t, "alice", entity.VisibilityPublic)
	out, err := fx.uc.UpdateOwn(context.Background(), p.ID, []string{"FREELANCER"}, UpdateProfileInput{
		DisplayName: strp("Alice vcl"),
		Bio:         strp("Designer đéo ngán deadline"),
		Headline:    strp("UI/UX, fuck yeah"),
	})
	if err != nil {
		t.Fatalf("UpdateOwn: %v", err)
	}
	if out.DisplayName != "Alice ***" || out.Bio != "Designer *** ngán deadline" || out.Headline != "UI/UX, **** yeah" {
		t.Fatalf("not masked (ADR-067): %+v", out)
	}
	if stored, _ := fx.profiles.GetByAccountID(context.Background(), p.ID); stored.Bio != out.Bio {
		t.Fatal("masked bio not persisted")
	}
}

func TestUpdateOwn_OrdinaryText_Unchanged(t *testing.T) {
	fx := newProfileFixture(t)
	p := fx.seed(t, "bob", entity.VisibilityPublic)
	out, err := fx.uc.UpdateOwn(context.Background(), p.ID, []string{"FREELANCER"}, UpdateProfileInput{Bio: strp("Thiết kế cho các shop, đeo kính")})
	if err != nil || out.Bio != "Thiết kế cho các shop, đeo kính" {
		t.Fatalf("bio = %q, %v", out.Bio, err)
	}
}

func TestProposeSkill_OnlyOffensiveWord_Refused(t *testing.T) {
	fx := newProfileFixture(t)
	p := fx.seed(t, "dev", entity.VisibilityPublic)
	fx.skills.addSkill("react", true)
	if _, _, err := fx.uc.ProposeSkill(context.Background(), p.ID, freelancer, "Fuck", "test"); !errors.Is(err, ErrValidation) {
		t.Fatalf("err = %v, want ErrValidation", err)
	}
}
