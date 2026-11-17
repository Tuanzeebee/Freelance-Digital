package usecase

import (
	"context"
	"errors"
	"fmt"
	"slices"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/repository"
)

// ErrUnknownTour: the id is not one of entity.TourIDs.
var ErrUnknownTour = errors.New("unknown tour")

// TourUsecase records which product tours an account has finished or skipped (ADR-051).
type TourUsecase struct {
	accounts repository.AccountRepository
}

// NewTourUsecase constructs a TourUsecase.
func NewTourUsecase(accounts repository.AccountRepository) *TourUsecase {
	return &TourUsecase{accounts: accounts}
}

// MarkSeen adds tourID to the account's seen tours (idempotent) and returns the list.
func (u *TourUsecase) MarkSeen(ctx context.Context, accountID uuid.UUID, tourID string) ([]string, error) {
	if !slices.Contains(entity.TourIDs, tourID) {
		return nil, ErrUnknownTour
	}
	seen, err := u.accounts.MarkTourSeen(ctx, accountID, tourID)
	if err != nil {
		return nil, fmt.Errorf("usecase.MarkTourSeen: %w", err)
	}
	return seen, nil
}
