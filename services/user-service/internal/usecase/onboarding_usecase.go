package usecase

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/repository"
)

var (
	ErrInvalidOnboarding = errors.New("invalid onboarding answers")
	ErrOnboardingDone    = errors.New("onboarding already completed")
)

// OnboardingInput is the first-sign-in survey as the web sends it.
type OnboardingInput struct {
	Persona     string
	Source      string
	Domains     []string
	PrimaryGoal string
}

// OnboardingUsecase records the first-sign-in survey once per account.
type OnboardingUsecase struct {
	tx  repository.Tx
	now func() time.Time
}

// NewOnboardingUsecase constructs an OnboardingUsecase.
func NewOnboardingUsecase(tx repository.Tx, now func() time.Time) *OnboardingUsecase {
	return &OnboardingUsecase{tx: tx, now: now}
}

// Complete marks the survey done, stores the answers and sets the marketplace
// persona in one transaction. A second call returns ErrOnboardingDone.
func (u *OnboardingUsecase) Complete(ctx context.Context, accountID uuid.UUID, in OnboardingInput) (time.Time, error) {
	o, err := normalizeOnboarding(accountID, in)
	if err != nil {
		return time.Time{}, err
	}
	// Freelancers and creators sell and buy; clients and studios only buy.
	persona := "BOTH"
	if o.Persona == "client" || o.Persona == "enterprise" {
		persona = "CLIENT"
	}
	at := u.now().UTC()
	err = u.tx.WithinTx(ctx, func(r repository.Repos) error {
		ok, err := r.Accounts.MarkOnboarded(ctx, accountID, at)
		if err != nil {
			return err
		}
		if !ok {
			return ErrOnboardingDone
		}
		if err := r.Onboarding.Create(ctx, o); err != nil {
			return err
		}
		return replacePersona(ctx, r.RBAC, accountID, persona)
	})
	if err != nil {
		return time.Time{}, fmt.Errorf("OnboardingUsecase.Complete: %w", err)
	}
	return at, nil
}

// replacePersona grants one persona role and revokes the other two, like
// RBACUsecase.SelectPersona but on the transaction's repository.
func replacePersona(ctx context.Context, rbac repository.RBACRepository, accountID uuid.UUID, code string) error {
	var target int
	var others []int
	for _, c := range PersonaRoles {
		role, err := rbac.GetRoleByCode(ctx, c)
		if err != nil {
			return fmt.Errorf("role %s: %w", c, err)
		}
		if c == code {
			target = role.ID
		} else {
			others = append(others, role.ID)
		}
	}
	return rbac.ReplaceRole(ctx, accountID, target, others, &accountID)
}

func normalizeOnboarding(accountID uuid.UUID, in OnboardingInput) (*entity.Onboarding, error) {
	clean := func(s string) string { return strings.ToLower(strings.TrimSpace(s)) }
	o := &entity.Onboarding{AccountID: accountID, Persona: clean(in.Persona), Source: clean(in.Source), PrimaryGoal: clean(in.PrimaryGoal)}
	if !slices.Contains(entity.OnboardingPersonas, o.Persona) ||
		!slices.Contains(entity.OnboardingSources, o.Source) ||
		!slices.Contains(entity.OnboardingGoals, o.PrimaryGoal) ||
		len(in.Domains) == 0 || len(in.Domains) > len(entity.OnboardingDomains) {
		return nil, ErrInvalidOnboarding
	}
	for _, d := range in.Domains {
		d = clean(d)
		if !slices.Contains(entity.OnboardingDomains, d) || slices.Contains(o.Domains, d) {
			return nil, ErrInvalidOnboarding
		}
		o.Domains = append(o.Domains, d)
	}
	return o, nil
}
