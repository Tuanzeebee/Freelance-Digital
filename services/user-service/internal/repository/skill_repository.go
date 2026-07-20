package repository

import (
	"context"
	"fmt"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
)

// SkillRepository reads the admin-managed skill catalog and writes
// profile↔skill links (profile-5).
type SkillRepository interface {
	ListActive(ctx context.Context) ([]entity.Skill, error)
	// GetActiveByIDs returns only the requested ids that exist AND are active —
	// the caller compares lengths to spot unknown/inactive ids (SKILL_UNKNOWN).
	GetActiveByIDs(ctx context.Context, ids []uuid.UUID) ([]entity.Skill, error)
	// ReplaceProfileSkills swaps the full skill set of a profile (PUT
	// semantics). Runs inside the caller's transaction.
	ReplaceProfileSkills(ctx context.Context, profileID uuid.UUID, items []entity.ProfileSkill) error
	// ListByProfileIDs returns the denormalized skills of many profiles at
	// once (AI matching read path).
	ListByProfileIDs(ctx context.Context, profileIDs []uuid.UUID) (map[uuid.UUID][]entity.ProfileSkill, error)
}

type pgSkillRepository struct {
	db Querier
}

// NewSkillRepository returns a Postgres-backed SkillRepository.
func NewSkillRepository(db Querier) SkillRepository {
	return &pgSkillRepository{db: db}
}

func (r *pgSkillRepository) ListActive(ctx context.Context) ([]entity.Skill, error) {
	rows, err := r.db.Query(ctx, `
		SELECT id, slug, name, category, is_active
		FROM skills WHERE is_active ORDER BY category, name`)
	if err != nil {
		return nil, fmt.Errorf("pgSkillRepository.ListActive: %w", err)
	}
	defer rows.Close()
	var out []entity.Skill
	for rows.Next() {
		var s entity.Skill
		if err := rows.Scan(&s.ID, &s.Slug, &s.Name, &s.Category, &s.IsActive); err != nil {
			return nil, fmt.Errorf("pgSkillRepository.ListActive scan: %w", err)
		}
		out = append(out, s)
	}
	return out, rows.Err()
}

func (r *pgSkillRepository) GetActiveByIDs(ctx context.Context, ids []uuid.UUID) ([]entity.Skill, error) {
	if len(ids) == 0 {
		return nil, nil
	}
	rows, err := r.db.Query(ctx, `
		SELECT id, slug, name, category, is_active
		FROM skills WHERE is_active AND id = ANY($1)`, ids)
	if err != nil {
		return nil, fmt.Errorf("pgSkillRepository.GetActiveByIDs: %w", err)
	}
	defer rows.Close()
	var out []entity.Skill
	for rows.Next() {
		var s entity.Skill
		if err := rows.Scan(&s.ID, &s.Slug, &s.Name, &s.Category, &s.IsActive); err != nil {
			return nil, fmt.Errorf("pgSkillRepository.GetActiveByIDs scan: %w", err)
		}
		out = append(out, s)
	}
	return out, rows.Err()
}

func (r *pgSkillRepository) ReplaceProfileSkills(ctx context.Context, profileID uuid.UUID, items []entity.ProfileSkill) error {
	if _, err := r.db.Exec(ctx, `DELETE FROM profile_skills WHERE profile_id = $1`, profileID); err != nil {
		return fmt.Errorf("pgSkillRepository.ReplaceProfileSkills delete: %w", err)
	}
	for _, it := range items {
		if _, err := r.db.Exec(ctx, `
			INSERT INTO profile_skills (profile_id, skill_id, level, years)
			VALUES ($1, $2, NULLIF($3,''), NULLIF($4,0))`,
			profileID, it.SkillID, it.Level, it.Years); err != nil {
			return fmt.Errorf("pgSkillRepository.ReplaceProfileSkills insert: %w", err)
		}
	}
	return nil
}

func (r *pgSkillRepository) ListByProfileIDs(ctx context.Context, profileIDs []uuid.UUID) (map[uuid.UUID][]entity.ProfileSkill, error) {
	out := make(map[uuid.UUID][]entity.ProfileSkill, len(profileIDs))
	if len(profileIDs) == 0 {
		return out, nil
	}
	rows, err := r.db.Query(ctx, `
		SELECT ps.profile_id, ps.skill_id, COALESCE(ps.level,''), COALESCE(ps.years,0),
		       s.slug, s.name, s.category
		FROM profile_skills ps
		JOIN skills s ON s.id = ps.skill_id
		WHERE ps.profile_id = ANY($1)
		ORDER BY s.category, s.name`, profileIDs)
	if err != nil {
		return nil, fmt.Errorf("pgSkillRepository.ListByProfileIDs: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var ps entity.ProfileSkill
		if err := rows.Scan(&ps.ProfileID, &ps.SkillID, &ps.Level, &ps.Years, &ps.Slug, &ps.Name, &ps.Category); err != nil {
			return nil, fmt.Errorf("pgSkillRepository.ListByProfileIDs scan: %w", err)
		}
		out[ps.ProfileID] = append(out[ps.ProfileID], ps)
	}
	return out, rows.Err()
}
