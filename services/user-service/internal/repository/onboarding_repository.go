package repository

import (
	"context"
	"fmt"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
)

// OnboardingRepository persists first-sign-in survey answers.
type OnboardingRepository interface {
	Create(ctx context.Context, o *entity.Onboarding) error
}

type pgOnboardingRepository struct {
	db Querier
}

// NewOnboardingRepository returns a Postgres-backed OnboardingRepository.
func NewOnboardingRepository(db Querier) OnboardingRepository {
	return &pgOnboardingRepository{db: db}
}

func (r *pgOnboardingRepository) Create(ctx context.Context, o *entity.Onboarding) error {
	_, err := r.db.Exec(ctx,
		`INSERT INTO account_onboarding (account_id, persona, source, domains, primary_goal) VALUES ($1, $2, $3, $4, $5)`,
		o.AccountID, o.Persona, o.Source, o.Domains, o.PrimaryGoal)
	if err != nil {
		return fmt.Errorf("pgOnboardingRepository.Create: %w", err)
	}
	return nil
}
