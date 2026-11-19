package usecase

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/repository"
)

// ErrTermsVersionInvalid: the client agreed to a version that is not the current one.
var ErrTermsVersionInvalid = errors.New("terms version invalid")

// TermsUsecase records acceptance of the platform terms (ADR-055).
type TermsUsecase struct {
	accounts repository.AccountRepository
	now      func() time.Time
}

// NewTermsUsecase constructs a TermsUsecase.
func NewTermsUsecase(accounts repository.AccountRepository, now func() time.Time) *TermsUsecase {
	return &TermsUsecase{accounts: accounts, now: now}
}

// Accept stores the current version. Repeating it keeps the first acceptance time.
func (u *TermsUsecase) Accept(ctx context.Context, accountID uuid.UUID, version string) (time.Time, error) {
	if version != entity.PlatformTermsVersion {
		return time.Time{}, ErrTermsVersionInvalid
	}
	at, err := u.accounts.AcceptTerms(ctx, accountID, version, u.now().UTC())
	if err != nil {
		return time.Time{}, fmt.Errorf("usecase.AcceptTerms: %w", err)
	}
	return at, nil
}
