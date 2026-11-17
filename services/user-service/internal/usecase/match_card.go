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
// Matching. Inactive cards keep the same keys but blank every profile field.
// avatar_url carries p.AvatarURL as given: emitMatchCard swaps in the public
// URL before publishing, never the raw storage key.
//
// ponytail: card refreshes on profile/skills edits only; persona switch or suspension waits for the next edit or make matching-backfill
func matchCard(p *entity.Profile, skillNames []string, roles []string, at time.Time) map[string]any {
	active := p.Visibility == entity.VisibilityPublic && isFreelancer(roles)
	card := map[string]any{
		"account_id":   p.ID,
		"username":     p.Username,
		"display_name": "",
		"avatar_url":   "",
		"headline":     "",
		"bio":          "",
		"skills":       []string{},
		"rating":       0.0,
		"rating_count": 0,
		"active":       active,
		"at":           at,
	}
	if !active {
		return card // inactive cards carry identity only: nothing private or unlisted reaches the index
	}
	if rating, err := strconv.ParseFloat(p.RatingAvg, 64); err == nil {
		card["rating"] = rating
	}
	if skillNames != nil {
		card["skills"] = skillNames
	}
	card["display_name"], card["avatar_url"] = p.DisplayName, p.AvatarURL
	card["headline"], card["bio"], card["rating_count"] = p.Headline, p.Bio, p.RatingCount
	return card
}

// emitMatchCard queues a profile.match_card inside the caller's transaction,
// reading the profile's current skill names from the catalog rows.
func (u *ProfileUsecase) emitMatchCard(ctx context.Context, r repository.Repos, p *entity.Profile, roles []string) error {
	byID, err := r.Skills.ListByProfileIDs(ctx, []uuid.UUID{p.ID})
	if err != nil {
		return fmt.Errorf("ProfileUsecase.emitMatchCard skills: %w", err)
	}
	names := make([]string, 0, len(byID[p.ID]))
	for _, s := range approvedOnly(byID[p.ID]) {
		names = append(names, s.Name)
	}
	sort.Strings(names)
	card := matchCard(p, names, roles, u.now())
	if card["active"] == true {
		card["avatar_url"] = u.avatarMirrorURL(p)
	}
	if err := r.Outbox.Insert(ctx, "profile.match_card", card); err != nil {
		return fmt.Errorf("ProfileUsecase.emitMatchCard: %w", err)
	}
	return nil
}
