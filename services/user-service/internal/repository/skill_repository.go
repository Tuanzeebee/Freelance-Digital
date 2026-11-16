package repository

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
)

// SkillRepository reads the admin-managed skill catalog and writes
// profile↔skill links (profile-5).
type SkillRepository interface {
	// ListActive is the public catalog: active AND approved rows (ADR-049).
	ListActive(ctx context.Context) ([]entity.Skill, error)
	// GetUsableByIDs returns the requested ids a profile may hold: active and
	// approved or pending. The caller compares lengths to spot the rest (SKILL_UNKNOWN).
	GetUsableByIDs(ctx context.Context, ids []uuid.UUID) ([]entity.Skill, error)
	// FindBySlug returns the row with that slug in any status, or ErrNotFound.
	FindBySlug(ctx context.Context, slug string) (*entity.Skill, error)
	// CreateProposal inserts a pending row; when the slug already exists it returns that row instead.
	CreateProposal(ctx context.Context, s entity.Skill) (entity.Skill, error)
	CountPendingBy(ctx context.Context, account uuid.UUID) (int, error)
	// ListProposals is the admin queue: pending rows, oldest first.
	ListProposals(ctx context.Context, limit int) ([]entity.SkillProposal, error)
	// GetForUpdate locks one row inside the caller's transaction; ErrNotFound when missing.
	GetForUpdate(ctx context.Context, id uuid.UUID) (*entity.Skill, error)
	SetReviewed(ctx context.Context, id uuid.UUID, status, slug, name, category string, mergeInto *uuid.UUID, reviewer uuid.UUID, at time.Time) error
	ProfilesUsing(ctx context.Context, id uuid.UUID) ([]uuid.UUID, error)
	// MoveProfileSkills re-points every profile row of from to to; a profile that already
	// holds to keeps its own row.
	MoveProfileSkills(ctx context.Context, from, to uuid.UUID) error
	DeleteProfileSkills(ctx context.Context, skillID uuid.UUID) error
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

const skillCols = `id, slug, name, category, is_active, status, proposed_by, proposed_at`

func scanSkill(row pgx.Row) (entity.Skill, error) {
	var s entity.Skill
	err := row.Scan(&s.ID, &s.Slug, &s.Name, &s.Category, &s.IsActive, &s.Status, &s.ProposedBy, &s.ProposedAt)
	return s, err
}

func (r *pgSkillRepository) listSkills(ctx context.Context, who, where string, args ...any) ([]entity.Skill, error) {
	rows, err := r.db.Query(ctx, `SELECT `+skillCols+` FROM skills WHERE `+where, args...)
	if err != nil {
		return nil, fmt.Errorf("pgSkillRepository.%s: %w", who, err)
	}
	defer rows.Close()
	var out []entity.Skill
	for rows.Next() {
		s, err := scanSkill(rows)
		if err != nil {
			return nil, fmt.Errorf("pgSkillRepository.%s scan: %w", who, err)
		}
		out = append(out, s)
	}
	return out, rows.Err()
}

func (r *pgSkillRepository) ListActive(ctx context.Context) ([]entity.Skill, error) {
	return r.listSkills(ctx, "ListActive", `is_active AND status = 'approved' ORDER BY category, name`)
}

func (r *pgSkillRepository) GetUsableByIDs(ctx context.Context, ids []uuid.UUID) ([]entity.Skill, error) {
	if len(ids) == 0 {
		return nil, nil
	}
	return r.listSkills(ctx, "GetUsableByIDs", `is_active AND status IN ('approved', 'pending') AND id = ANY($1)`, ids)
}

func (r *pgSkillRepository) one(ctx context.Context, who, query string, args ...any) (*entity.Skill, error) {
	s, err := scanSkill(r.db.QueryRow(ctx, query, args...))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("pgSkillRepository.%s: %w", who, err)
	}
	return &s, nil
}

func (r *pgSkillRepository) FindBySlug(ctx context.Context, slug string) (*entity.Skill, error) {
	return r.one(ctx, "FindBySlug", `SELECT `+skillCols+` FROM skills WHERE slug = $1`, slug)
}

func (r *pgSkillRepository) GetForUpdate(ctx context.Context, id uuid.UUID) (*entity.Skill, error) {
	return r.one(ctx, "GetForUpdate", `SELECT `+skillCols+` FROM skills WHERE id = $1 FOR UPDATE`, id)
}

func (r *pgSkillRepository) CreateProposal(ctx context.Context, in entity.Skill) (entity.Skill, error) {
	s, err := r.one(ctx, "CreateProposal", `
		INSERT INTO skills (slug, name, category, status, proposed_by, proposed_at)
		VALUES ($1, $2, $3, 'pending', $4, $5)
		ON CONFLICT (slug) DO NOTHING
		RETURNING `+skillCols, in.Slug, in.Name, in.Category, in.ProposedBy, in.ProposedAt)
	if errors.Is(err, ErrNotFound) { // the slug is taken: hand back that row
		if s, err = r.FindBySlug(ctx, in.Slug); err != nil {
			return entity.Skill{}, fmt.Errorf("pgSkillRepository.CreateProposal existing: %w", err)
		}
	} else if err != nil {
		return entity.Skill{}, err
	}
	return *s, nil
}

func (r *pgSkillRepository) CountPendingBy(ctx context.Context, account uuid.UUID) (int, error) {
	var n int
	if err := r.db.QueryRow(ctx, `SELECT count(*) FROM skills WHERE status = 'pending' AND proposed_by = $1`, account).Scan(&n); err != nil {
		return 0, fmt.Errorf("pgSkillRepository.CountPendingBy: %w", err)
	}
	return n, nil
}

func (r *pgSkillRepository) ListProposals(ctx context.Context, limit int) ([]entity.SkillProposal, error) {
	rows, err := r.db.Query(ctx, `
		SELECT s.id, s.slug, s.name, s.category, s.is_active, s.status, s.proposed_by, s.proposed_at,
		       COALESCE(p.username::text, ''),
		       (SELECT count(*) FROM profile_skills ps WHERE ps.skill_id = s.id)
		FROM skills s LEFT JOIN profiles p ON p.id = s.proposed_by
		WHERE s.status = 'pending'
		ORDER BY s.proposed_at, s.id
		LIMIT $1`, limit)
	if err != nil {
		return nil, fmt.Errorf("pgSkillRepository.ListProposals: %w", err)
	}
	defer rows.Close()
	var out []entity.SkillProposal
	for rows.Next() {
		var q entity.SkillProposal
		var by *uuid.UUID
		var at *time.Time
		if err := rows.Scan(&q.ID, &q.Slug, &q.Name, &q.Category, &q.IsActive, &q.Status, &by, &at, &q.ProposerUsername, &q.UsedBy); err != nil {
			return nil, fmt.Errorf("pgSkillRepository.ListProposals scan: %w", err)
		}
		if by != nil {
			q.ProposedBy = *by
		}
		if at != nil {
			q.ProposedAt = *at
		}
		out = append(out, q)
	}
	return out, rows.Err()
}

func (r *pgSkillRepository) SetReviewed(ctx context.Context, id uuid.UUID, status, slug, name, category string, mergeInto *uuid.UUID, reviewer uuid.UUID, at time.Time) error {
	if _, err := r.db.Exec(ctx, `
		UPDATE skills SET status = $2, slug = $3, name = $4, category = $5, merged_into = $6, reviewed_by = $7, reviewed_at = $8
		WHERE id = $1`, id, status, slug, name, category, mergeInto, reviewer, at); err != nil {
		return fmt.Errorf("pgSkillRepository.SetReviewed: %w", err)
	}
	return nil
}

func (r *pgSkillRepository) ProfilesUsing(ctx context.Context, id uuid.UUID) ([]uuid.UUID, error) {
	rows, err := r.db.Query(ctx, `SELECT profile_id FROM profile_skills WHERE skill_id = $1 ORDER BY profile_id`, id)
	if err != nil {
		return nil, fmt.Errorf("pgSkillRepository.ProfilesUsing: %w", err)
	}
	defer rows.Close()
	var out []uuid.UUID
	for rows.Next() {
		var p uuid.UUID
		if err := rows.Scan(&p); err != nil {
			return nil, fmt.Errorf("pgSkillRepository.ProfilesUsing scan: %w", err)
		}
		out = append(out, p)
	}
	return out, rows.Err()
}

func (r *pgSkillRepository) MoveProfileSkills(ctx context.Context, from, to uuid.UUID) error {
	if _, err := r.db.Exec(ctx, `
		INSERT INTO profile_skills (profile_id, skill_id, level, years)
		SELECT profile_id, $2, level, years FROM profile_skills WHERE skill_id = $1
		ON CONFLICT (profile_id, skill_id) DO NOTHING`, from, to); err != nil {
		return fmt.Errorf("pgSkillRepository.MoveProfileSkills copy: %w", err)
	}
	return r.DeleteProfileSkills(ctx, from)
}

func (r *pgSkillRepository) DeleteProfileSkills(ctx context.Context, skillID uuid.UUID) error {
	if _, err := r.db.Exec(ctx, `DELETE FROM profile_skills WHERE skill_id = $1`, skillID); err != nil {
		return fmt.Errorf("pgSkillRepository.DeleteProfileSkills: %w", err)
	}
	return nil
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
		       s.slug, s.name, s.category, s.status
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
		if err := rows.Scan(&ps.ProfileID, &ps.SkillID, &ps.Level, &ps.Years, &ps.Slug, &ps.Name, &ps.Category, &ps.Status); err != nil {
			return nil, fmt.Errorf("pgSkillRepository.ListByProfileIDs scan: %w", err)
		}
		out[ps.ProfileID] = append(out[ps.ProfileID], ps)
	}
	return out, rows.Err()
}
