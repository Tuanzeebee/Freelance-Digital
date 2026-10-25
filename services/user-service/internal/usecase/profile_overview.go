package usecase

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/repository"
	"github.com/google/uuid"
	"math/big"
)

type OverviewUsecase struct{ store repository.OverviewRepository }

func NewOverviewUsecase(store repository.OverviewRepository) *OverviewUsecase {
	return &OverviewUsecase{store: store}
}

// Verified transaction reviews only: 5 stars maps to 100, 1 star to 20.
// No reviews means unknown, not a fabricated zero or a starting bonus.
func reputationScore(average string, count int) *int {
	if count < 1 {
		return nil
	}
	r, ok := new(big.Rat).SetString(average)
	if !ok || r.Sign() < 0 || r.Cmp(big.NewRat(5, 1)) > 0 {
		return nil
	}
	r.Mul(r, big.NewRat(20, 1))
	r.Add(r, big.NewRat(1, 2))
	n := new(big.Int).Quo(r.Num(), r.Denom())
	score := int(n.Int64())
	return &score
}
func (u *OverviewUsecase) Get(ctx context.Context, id uuid.UUID, cursor string) (*entity.ProfileOverview, error) {
	var after *repository.OverviewCursor
	if cursor != "" {
		b, err := base64.RawURLEncoding.DecodeString(cursor)
		if err != nil || len(b) > 512 {
			return nil, fmt.Errorf("Overview.Get: %w", ErrValidation)
		}
		after = &repository.OverviewCursor{}
		if err := json.Unmarshal(b, after); err != nil || after.At.IsZero() || len(after.ID) > 100 || after.ID == "" {
			return nil, fmt.Errorf("Overview.Get: %w", ErrValidation)
		}
	}
	out, err := u.store.Get(ctx, id, after)
	if errors.Is(err, repository.ErrNotFound) {
		return nil, fmt.Errorf("Overview.Get: %w", ErrProfileNotFound)
	}
	if err != nil {
		return nil, fmt.Errorf("Overview.Get: %w", err)
	}
	out.ReputationScore = reputationScore(out.RatingAverage, out.ReviewCount)
	out.ReputationMethod = "verified_review_average_x20"
	if len(out.Activities) > 20 {
		out.Activities = out.Activities[:20]
		last := out.Activities[19]
		raw, err := json.Marshal(repository.OverviewCursor{At: last.At, ID: last.ID})
		if err != nil {
			return nil, fmt.Errorf("Overview.Get: cursor: %w", err)
		}
		out.NextCursor = base64.RawURLEncoding.EncodeToString(raw)
	}
	return out, nil
}
