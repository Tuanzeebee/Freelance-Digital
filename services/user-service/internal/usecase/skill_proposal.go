package usecase

// Skill proposals (ADR-049): a freelancer adds a skill missing from the catalog. It is a pending
// skills row usable on profiles at once, kept out of matching and public reads until an admin
// approves it.

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/google/uuid"
	"golang.org/x/text/runes"
	"golang.org/x/text/transform"
	"golang.org/x/text/unicode/norm"

	profanity "github.com/Tuanzeebee/Freelance-Digital/packages/go-profanity"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/repository"
)

// ErrSkillProposalLimit is a sixth pending proposal from one account (429 SKILL_PROPOSAL_LIMIT).
var ErrSkillProposalLimit = errors.New("skill proposal limit")

const (
	maxPendingProposals = 5
	minSkillName        = 2
	maxSkillName        = 40
)

// CleanSkillName trims and collapses whitespace, then checks 2–40 runes of letters, digits,
// spaces and + # . - / with at least one letter or digit.
func CleanSkillName(name string) (string, error) {
	clean := strings.Join(strings.Fields(name), " ")
	n := utf8.RuneCountInString(clean)
	if n < minSkillName || n > maxSkillName {
		return "", fmt.Errorf("%w: skill name %d-%d characters", ErrValidation, minSkillName, maxSkillName)
	}
	alnum := false
	for _, r := range clean {
		switch {
		case unicode.IsLetter(r) || unicode.IsDigit(r) || unicode.Is(unicode.Mn, r):
			alnum = true
		case r == ' ' || strings.ContainsRune("+#.-/", r):
		default:
			return "", fmt.Errorf("%w: skill name character %q", ErrValidation, r)
		}
	}
	if !alnum {
		return "", fmt.Errorf("%w: skill name needs a letter or digit", ErrValidation)
	}
	return clean, nil
}

// SkillSlug folds a name to its dedup key: lower case, no diacritics, đ→d, only [a-z0-9+#].
// "React.js", "ReactJS" and "react js" share the slug "reactjs".
func SkillSlug(name string) string {
	folded, _, err := transform.String(transform.Chain(norm.NFD, runes.Remove(runes.In(unicode.Mn)), norm.NFC), name)
	if err != nil {
		folded = name
	}
	var b strings.Builder
	for _, r := range strings.ToLower(folded) {
		switch {
		case r == 'đ':
			b.WriteRune('d')
		case r >= 'a' && r <= 'z', r >= '0' && r <= '9', r == '+', r == '#':
			b.WriteRune(r)
		}
	}
	return b.String()
}

// ProposeSkill resolves a typed skill name to a usable skill: the approved one with the same slug,
// the pending proposal someone already made, or a new pending row. created reports the last case.
func (u *ProfileUsecase) ProposeSkill(ctx context.Context, accountID uuid.UUID, roles []string, name, category string) (entity.Skill, bool, error) {
	if !isFreelancer(roles) {
		return entity.Skill{}, false, ErrFreelancerOnly
	}
	clean, err := CleanSkillName(name)
	if err != nil {
		return entity.Skill{}, false, err
	}
	// ADR-067: a name that is only an offensive word folds to an empty slug and is refused below.
	clean = profanity.Mask(clean)
	slug := SkillSlug(clean)
	if utf8.RuneCountInString(slug) < minSkillName {
		return entity.Skill{}, false, fmt.Errorf("%w: skill name too short once folded", ErrValidation)
	}
	if ok, err := u.knownCategory(ctx, category); err != nil {
		return entity.Skill{}, false, fmt.Errorf("ProfileUsecase.ProposeSkill: %w", err)
	} else if !ok {
		return entity.Skill{}, false, fmt.Errorf("%w: category", ErrValidation)
	}

	existing, err := u.skills.FindBySlug(ctx, slug)
	switch {
	case err == nil:
		return usableOrUnknown(*existing)
	case !errors.Is(err, repository.ErrNotFound):
		return entity.Skill{}, false, fmt.Errorf("ProfileUsecase.ProposeSkill: %w", err)
	}

	pending, err := u.skills.CountPendingBy(ctx, accountID)
	if err != nil {
		return entity.Skill{}, false, fmt.Errorf("ProfileUsecase.ProposeSkill: %w", err)
	}
	if pending >= maxPendingProposals {
		return entity.Skill{}, false, ErrSkillProposalLimit
	}
	now := u.now()
	row, err := u.skills.CreateProposal(ctx, entity.Skill{Slug: slug, Name: clean, Category: category, ProposedBy: &accountID, ProposedAt: &now})
	if err != nil {
		return entity.Skill{}, false, fmt.Errorf("ProfileUsecase.ProposeSkill: %w", err)
	}
	if row.ProposedBy == nil || *row.ProposedBy != accountID || row.Status != entity.SkillPending {
		return usableOrUnknown(row) // lost a race: another account created the slug first
	}
	return row, true, nil
}

// usableOrUnknown hands back an existing row a profile may hold; rejected or switched-off rows are not reopened.
func usableOrUnknown(s entity.Skill) (entity.Skill, bool, error) {
	if !s.IsActive || s.Status == entity.SkillRejected {
		return entity.Skill{}, false, ErrSkillUnknown
	}
	return s, false, nil
}

func (u *ProfileUsecase) knownCategory(ctx context.Context, category string) (bool, error) {
	if category == entity.SkillCategoryOther {
		return true, nil
	}
	catalog, err := u.skills.ListActive(ctx)
	if err != nil {
		return false, err
	}
	for _, s := range catalog {
		if s.Category == category {
			return true, nil
		}
	}
	return false, nil
}

// approvedIDs lists the approved ids among catalog rows (profile.skills_updated feeds matching).
func approvedIDs(in []entity.Skill) []uuid.UUID {
	out := make([]uuid.UUID, 0, len(in))
	for _, s := range in {
		if s.Status == entity.SkillApproved {
			out = append(out, s.ID)
		}
	}
	return out
}

// approvedOnly drops pending skills: matching, cards and other people's views see only approved ones.
func approvedOnly(in []entity.ProfileSkill) []entity.ProfileSkill {
	out := make([]entity.ProfileSkill, 0, len(in))
	for _, s := range in {
		if s.Status == entity.SkillApproved {
			out = append(out, s)
		}
	}
	return out
}
