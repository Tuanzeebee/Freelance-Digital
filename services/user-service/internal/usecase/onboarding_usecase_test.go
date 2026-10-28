package usecase

import (
	"context"
	"errors"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/repository"
)

type fakeOnboardingRepo struct{ saved []entity.Onboarding }

func (f *fakeOnboardingRepo) Create(_ context.Context, o *entity.Onboarding) error {
	f.saved = append(f.saved, *o)
	return nil
}

// failingRoleRepo makes the persona step fail inside the transaction.
type failingRoleRepo struct {
	*fakeRBACRepo
	err error
}

func (f failingRoleRepo) ReplaceRole(context.Context, uuid.UUID, int, []int, *uuid.UUID) error {
	return f.err
}

// countingTx records whether a transaction was opened at all.
type countingTx struct {
	fakeTx
	opened int
}

func (c *countingTx) WithinTx(ctx context.Context, fn func(r repository.Repos) error) error {
	c.opened++
	return c.fakeTx.WithinTx(ctx, fn)
}

type onboardingFixture struct {
	uc      *OnboardingUsecase
	id      uuid.UUID
	at      time.Time
	accts   *fakeAccountRepo
	rbac    *fakeRBACRepo
	answers *fakeOnboardingRepo
	tx      *countingTx
}

func newOnboardingFixture(t *testing.T) *onboardingFixture {
	t.Helper()
	f := &onboardingFixture{id: uuid.New(), at: time.Date(2026, 10, 28, 9, 0, 0, 0, time.UTC),
		accts: newFakeAccountRepo(), rbac: newFakeRBACRepo(), answers: &fakeOnboardingRepo{}}
	f.accts.accounts[f.id] = &entity.Account{ID: f.id, Username: "new"}
	// An admin who also picked CLIENT earlier: only the persona role may change.
	f.rbac.accountRoles[f.id] = []string{"ADMIN", "CLIENT"}
	f.tx = &countingTx{fakeTx: fakeTx{repos: repository.Repos{Accounts: f.accts, RBAC: f.rbac, Onboarding: f.answers}}}
	f.uc = NewOnboardingUsecase(f.tx, func() time.Time { return f.at })
	return f
}

func validOnboarding() OnboardingInput {
	return OnboardingInput{Persona: "freelancer", Source: "youtube", Domains: []string{"web3_blockchain", "ui_ux_design"}, PrimaryGoal: "smart_escrow"}
}

func TestOnboardingUsecase_Complete_Freelancer_MarksSavesAndGrantsBoth(t *testing.T) {
	f := newOnboardingFixture(t)
	at, err := f.uc.Complete(context.Background(), f.id, validOnboarding())
	if err != nil || !at.Equal(f.at) {
		t.Fatalf("Complete = %v, %v; want %v, nil", at, err, f.at)
	}
	if got := f.accts.accounts[f.id].OnboardingCompletedAt; got == nil || !got.Equal(f.at) {
		t.Fatalf("completion not recorded: %v", got)
	}
	want := entity.Onboarding{AccountID: f.id, Persona: "freelancer", Source: "youtube", Domains: []string{"web3_blockchain", "ui_ux_design"}, PrimaryGoal: "smart_escrow"}
	if len(f.answers.saved) != 1 || !onboardingEqual(f.answers.saved[0], want) {
		t.Fatalf("saved %+v; want %+v", f.answers.saved, want)
	}
	if roles := f.rbac.accountRoles[f.id]; !slices.Contains(roles, "BOTH") || !slices.Contains(roles, "ADMIN") || slices.Contains(roles, "CLIENT") {
		t.Fatalf("roles = %v; want ADMIN kept, CLIENT replaced by BOTH", roles)
	}
}

func TestOnboardingUsecase_Complete_Enterprise_GrantsClient(t *testing.T) {
	f := newOnboardingFixture(t)
	f.rbac.accountRoles[f.id] = []string{"FREELANCER"}
	in := validOnboarding()
	in.Persona = "enterprise"
	if _, err := f.uc.Complete(context.Background(), f.id, in); err != nil {
		t.Fatal(err)
	}
	if roles := f.rbac.accountRoles[f.id]; !slices.Equal(roles, []string{"CLIENT"}) {
		t.Fatalf("roles = %v; want [CLIENT]", roles)
	}
}

func TestOnboardingUsecase_Complete_AlreadyDone_ReturnsErrOnboardingDone(t *testing.T) {
	f := newOnboardingFixture(t)
	done := f.at.Add(-time.Hour)
	f.accts.accounts[f.id].OnboardingCompletedAt = &done
	_, err := f.uc.Complete(context.Background(), f.id, validOnboarding())
	if !errors.Is(err, ErrOnboardingDone) {
		t.Fatalf("err = %v; want ErrOnboardingDone", err)
	}
	if len(f.answers.saved) != 0 || !slices.Equal(f.rbac.accountRoles[f.id], []string{"ADMIN", "CLIENT"}) {
		t.Fatalf("a second submit changed data: answers %v roles %v", f.answers.saved, f.rbac.accountRoles[f.id])
	}
}

func TestOnboardingUsecase_Complete_InvalidInput_ReturnsErrInvalidOnboarding(t *testing.T) {
	thirteen := append(slices.Clone(entity.OnboardingDomains), "web3_blockchain")
	cases := map[string]func(*OnboardingInput){
		"admin persona":    func(in *OnboardingInput) { in.Persona = "admin" },
		"unknown source":   func(in *OnboardingInput) { in.Source = "radio" },
		"empty goal":       func(in *OnboardingInput) { in.PrimaryGoal = "" },
		"no domains":       func(in *OnboardingInput) { in.Domains = nil },
		"unknown domain":   func(in *OnboardingInput) { in.Domains = []string{"hacking"} },
		"duplicate domain": func(in *OnboardingInput) { in.Domains = []string{"ai_ml", "ai_ml"} },
		"13 domains":       func(in *OnboardingInput) { in.Domains = thirteen },
	}
	for name, mutate := range cases {
		t.Run(name, func(t *testing.T) {
			f := newOnboardingFixture(t)
			in := validOnboarding()
			mutate(&in)
			if _, err := f.uc.Complete(context.Background(), f.id, in); !errors.Is(err, ErrInvalidOnboarding) {
				t.Fatalf("err = %v; want ErrInvalidOnboarding", err)
			}
			if f.tx.opened != 0 {
				t.Fatal("invalid answers must be rejected before any transaction")
			}
		})
	}
}

func TestOnboardingUsecase_Complete_TrimsAndLowercases(t *testing.T) {
	f := newOnboardingFixture(t)
	in := OnboardingInput{Persona: " Freelancer ", Source: "YouTube", Domains: []string{" AI_ML"}, PrimaryGoal: "Smart_Escrow "}
	if _, err := f.uc.Complete(context.Background(), f.id, in); err != nil {
		t.Fatal(err)
	}
	want := entity.Onboarding{AccountID: f.id, Persona: "freelancer", Source: "youtube", Domains: []string{"ai_ml"}, PrimaryGoal: "smart_escrow"}
	if !onboardingEqual(f.answers.saved[0], want) {
		t.Fatalf("saved %+v; want %+v", f.answers.saved[0], want)
	}
}

func TestOnboardingUsecase_Complete_RoleFails_ReturnsWrappedError(t *testing.T) {
	f := newOnboardingFixture(t)
	boom := errors.New("boom")
	f.tx.repos.RBAC = failingRoleRepo{fakeRBACRepo: f.rbac, err: boom}
	_, err := f.uc.Complete(context.Background(), f.id, validOnboarding())
	if !errors.Is(err, boom) || !strings.Contains(err.Error(), "OnboardingUsecase.Complete") {
		t.Fatalf("err = %v; want wrapped boom", err)
	}
}

func onboardingEqual(a, b entity.Onboarding) bool {
	return a.AccountID == b.AccountID && a.Persona == b.Persona && a.Source == b.Source &&
		slices.Equal(a.Domains, b.Domains) && a.PrimaryGoal == b.PrimaryGoal
}
