package usecase

import (
	"context"
	"fmt"
	"strings"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/repository"
)

// ProfileComplete is ADR-048 D8: a bio, a headline and at least one skill (avatar optional). A
// complete profile earns Free accounts a bonus project slot in billing-service.
func ProfileComplete(bio, headline string, skills int) bool {
	return strings.TrimSpace(bio) != "" && strings.TrimSpace(headline) != "" && skills > 0
}

func skillCount(ctx context.Context, r repository.Repos, id uuid.UUID) (int, error) {
	byID, err := r.Skills.ListByProfileIDs(ctx, []uuid.UUID{id})
	if err != nil {
		return 0, fmt.Errorf("skillCount: %w", err)
	}
	return len(byID[id]), nil
}

// emitCompleteness publishes profile.completeness only when a save changed the answer.
func (u *ProfileUsecase) emitCompleteness(ctx context.Context, r repository.Repos, id uuid.UUID, before, after bool) error {
	if before == after {
		return nil
	}
	return r.Outbox.Insert(ctx, "profile.completeness", map[string]any{"account_id": id, "complete": after, "at": u.now()})
}
