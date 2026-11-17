package usecase

// Admin review of skill proposals (ADR-049): approve (optionally renamed or recategorised), merge
// into an approved skill, or reject. Every profile holding the proposal is updated in the same
// transaction: matching sees the change and the profile-complete bonus follows.

import (
	"context"
	"errors"
	"fmt"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/repository"
)

// ErrSkillNotPending is a review of a skill that is not waiting for one (409 SKILL_NOT_PENDING).
var ErrSkillNotPending = errors.New("skill not pending")

// SkillReview is one admin decision on a proposal.
type SkillReview struct {
	Action    string // approve | reject | merge
	MergeInto *uuid.UUID
	Name      string // approve: optional new name
	Category  string // approve: optional new category
}

// SkillProposals is the admin queue, oldest first.
func (u *ProfileUsecase) SkillProposals(ctx context.Context, limit int) ([]entity.SkillProposal, error) {
	if limit <= 0 || limit > 200 {
		limit = 50
	}
	out, err := u.skills.ListProposals(ctx, limit)
	if err != nil {
		return nil, fmt.Errorf("ProfileUsecase.SkillProposals: %w", err)
	}
	if out == nil {
		out = []entity.SkillProposal{}
	}
	return out, nil
}

// ReviewSkill applies one decision to a pending proposal.
func (u *ProfileUsecase) ReviewSkill(ctx context.Context, reviewer, id uuid.UUID, in SkillReview) error {
	switch in.Action {
	case "approve", "reject":
	case "merge":
		if in.MergeInto == nil {
			return fmt.Errorf("%w: merge_into required", ErrValidation)
		}
	default:
		return fmt.Errorf("%w: action", ErrValidation)
	}
	var usernames []string
	err := u.tx.WithinTx(ctx, func(r repository.Repos) error {
		s, err := r.Skills.GetForUpdate(ctx, id)
		if errors.Is(err, repository.ErrNotFound) {
			return ErrSkillUnknown
		}
		if err != nil {
			return err
		}
		if s.Status != entity.SkillPending {
			return ErrSkillNotPending
		}
		users, err := r.Skills.ProfilesUsing(ctx, id)
		if err != nil {
			return err
		}
		before := make(map[uuid.UUID]int, len(users))
		for _, pid := range users {
			if before[pid], err = skillCount(ctx, r, pid); err != nil {
				return err
			}
		}
		now := u.now()
		switch in.Action {
		case "approve":
			slug, name, category, err := u.approvedFields(ctx, r, s, in)
			if err != nil {
				return err
			}
			err = r.Skills.SetReviewed(ctx, id, entity.SkillApproved, slug, name, category, nil, reviewer, now)
			if err != nil {
				return err
			}
		case "merge":
			if *in.MergeInto == id {
				return ErrSkillUnknown
			}
			target, err := r.Skills.GetUsableByIDs(ctx, []uuid.UUID{*in.MergeInto})
			if err != nil {
				return err
			}
			if len(target) != 1 || target[0].Status != entity.SkillApproved {
				return ErrSkillUnknown
			}
			if err := r.Skills.MoveProfileSkills(ctx, id, target[0].ID); err != nil {
				return err
			}
			if err := r.Skills.SetReviewed(ctx, id, entity.SkillRejected, s.Slug, s.Name, s.Category, in.MergeInto, reviewer, now); err != nil {
				return err
			}
		case "reject":
			if err := r.Skills.DeleteProfileSkills(ctx, id); err != nil {
				return err
			}
			if err := r.Skills.SetReviewed(ctx, id, entity.SkillRejected, s.Slug, s.Name, s.Category, nil, reviewer, now); err != nil {
				return err
			}
		}
		for _, pid := range users {
			name, err := u.refreshSkillsOf(ctx, r, pid, before[pid])
			if err != nil {
				return err
			}
			usernames = append(usernames, name)
		}
		return nil
	})
	if err != nil {
		return fmt.Errorf("ProfileUsecase.ReviewSkill: %w", err)
	}
	for _, name := range usernames {
		u.invalidatePublic(ctx, name)
	}
	return nil
}

// approvedFields applies an optional rename or recategorisation; a new slug may not collide.
func (u *ProfileUsecase) approvedFields(ctx context.Context, r repository.Repos, s *entity.Skill, in SkillReview) (slug, name, category string, err error) {
	slug, name, category = s.Slug, s.Name, s.Category
	if in.Name != "" {
		if name, err = CleanSkillName(in.Name); err != nil {
			return "", "", "", err
		}
		slug = SkillSlug(name)
		if slug != s.Slug {
			other, err := r.Skills.FindBySlug(ctx, slug)
			switch {
			case err == nil && other.ID != s.ID:
				return "", "", "", fmt.Errorf("%w: %q already exists, merge instead", ErrValidation, other.Name)
			case err != nil && !errors.Is(err, repository.ErrNotFound):
				return "", "", "", err
			}
		}
	}
	if in.Category != "" && in.Category != s.Category {
		catalog, err := r.Skills.ListActive(ctx)
		if err != nil {
			return "", "", "", err
		}
		known := in.Category == entity.SkillCategoryOther
		for _, c := range catalog {
			known = known || c.Category == in.Category
		}
		if !known {
			return "", "", "", fmt.Errorf("%w: category", ErrValidation)
		}
		category = in.Category
	}
	return slug, name, category, nil
}

// refreshSkillsOf re-emits what depends on one profile's skills after a review: completeness
// (only when it changed), profile.skills_updated with the approved ids, and the match card.
func (u *ProfileUsecase) refreshSkillsOf(ctx context.Context, r repository.Repos, pid uuid.UUID, before int) (string, error) {
	p, err := r.Profiles.GetForUpdate(ctx, pid)
	if err != nil {
		return "", fmt.Errorf("refreshSkillsOf profile: %w", err)
	}
	byID, err := r.Skills.ListByProfileIDs(ctx, []uuid.UUID{pid})
	if err != nil {
		return "", fmt.Errorf("refreshSkillsOf skills: %w", err)
	}
	if err := u.emitCompleteness(ctx, r, pid, ProfileComplete(p.Bio, p.Headline, before), ProfileComplete(p.Bio, p.Headline, len(byID[pid]))); err != nil {
		return "", err
	}
	ids := make([]uuid.UUID, 0, len(byID[pid]))
	for _, s := range approvedOnly(byID[pid]) {
		ids = append(ids, s.SkillID)
	}
	if err := r.Outbox.Insert(ctx, "profile.skills_updated", map[string]any{"account_id": pid, "skill_ids": ids, "at": u.now()}); err != nil {
		return "", err
	}
	roles, err := r.RBAC.AccountRoles(ctx, pid)
	if err != nil {
		return "", fmt.Errorf("refreshSkillsOf roles: %w", err)
	}
	codes := make([]string, len(roles))
	for i, role := range roles {
		codes[i] = role.Code
	}
	return p.Username, u.emitMatchCard(ctx, r, p, codes)
}
