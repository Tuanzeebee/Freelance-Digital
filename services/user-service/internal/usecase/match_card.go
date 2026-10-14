package usecase

import (
	"context"
	"fmt"
	"sort"
	"strconv"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/repository"
)

// matchCard is the profile.match_card payload ai-service indexes for AI
// Matching. avatar_url carries p.AvatarURL as given: emitMatchCard swaps in
// the public URL before publishing, never the raw storage key.
//
// ponytail: card refreshes on profile/skills edits only; persona switch or suspension waits for the next edit or make matching-backfill
func matchCard(p *entity.Profile, skillNames []string, roles []string, at time.Time) map[string]any {
	rating, err := strconv.ParseFloat(p.RatingAvg, 64)
	if err != nil {
		rating = 0
	}
	if skillNames == nil {
		skillNames = []string{}
	}
	return map[string]any{
		"account_id":   p.ID,
		"username":     p.Username,
		"display_name": p.DisplayName,
		"avatar_url":   p.AvatarURL,
		"headline":     p.Headline,
		"bio":          p.Bio,
		"skills":       skillNames,
		"rating":       rating,
		"rating_count": p.RatingCount,
		"active":       p.Visibility == entity.VisibilityPublic && isFreelancer(roles),
		"at":           at,
	}
}

// emitMatchCard queues a profile.match_card inside the caller's transaction,
// reading the profile's current skill names from the catalog rows.
func (u *ProfileUsecase) emitMatchCard(ctx context.Context, r repository.Repos, p *entity.Profile, roles []string) error {
	byID, err := r.Skills.ListByProfileIDs(ctx, []uuid.UUID{p.ID})
	if err != nil {
		return fmt.Errorf("ProfileUsecase.emitMatchCard skills: %w", err)
	}
	names := make([]string, 0, len(byID[p.ID]))
	for _, s := range byID[p.ID] {
		names = append(names, s.Name)
	}
	sort.Strings(names)
	card := matchCard(p, names, roles, u.now())
	card["avatar_url"] = u.avatarMirrorURL(p)
	if err := r.Outbox.Insert(ctx, "profile.match_card", card); err != nil {
		return fmt.Errorf("ProfileUsecase.emitMatchCard: %w", err)
	}
	return nil
}
