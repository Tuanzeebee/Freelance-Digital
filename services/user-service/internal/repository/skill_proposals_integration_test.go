package repository

import (
	"context"
	"errors"
	"os"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
)

// skillPool connects to a disposable migrated DB and creates one account + profile that proposes.
func skillPool(t *testing.T) (*pgxpool.Pool, uuid.UUID) {
	t.Helper()
	raw := os.Getenv("PROFILE_TEST_DATABASE_URL")
	if raw == "" {
		if os.Getenv("CI") != "" {
			t.Fatal("PROFILE_TEST_DATABASE_URL not set: disposable migrated DB required")
		}
		t.Skip("PROFILE_TEST_DATABASE_URL not set: disposable migrated DB required")
	}
	ctx := context.Background()
	pool, err := pgxpool.New(ctx, raw)
	if err != nil {
		t.Fatal(err)
	}
	id := newSkillProfile(t, pool)
	t.Cleanup(pool.Close)
	return pool, id
}

func newSkillProfile(t *testing.T, pool *pgxpool.Pool) uuid.UUID {
	t.Helper()
	ctx := context.Background()
	id := uuid.New()
	name := "s" + id.String()[:8]
	if err := NewAccountRepository(pool).Create(ctx, &entity.Account{ID: id, Username: name, Email: id.String() + "@example.com"}); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `INSERT INTO profiles (id, username, display_name) VALUES ($1, $2, $3)`, id, name, name); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_, _ = pool.Exec(ctx, `DELETE FROM profile_skills WHERE profile_id=$1`, id)
		_, _ = pool.Exec(ctx, `UPDATE skills SET merged_into=NULL WHERE proposed_by=$1`, id)
		_, _ = pool.Exec(ctx, `DELETE FROM skills WHERE proposed_by=$1`, id)
		_, _ = pool.Exec(ctx, `DELETE FROM accounts WHERE id=$1`, id)
	})
	return id
}

func proposal(by uuid.UUID, slug string) entity.Skill {
	now := time.Now().UTC()
	return entity.Skill{Slug: slug, Name: slug, Category: "frontend", Status: entity.SkillPending, ProposedBy: &by, ProposedAt: &now}
}

func uniqueSlug() string { return "t" + uuid.NewString()[:12] }

func TestSkillRepo_CreateProposal_ConflictReturnsExisting(t *testing.T) {
	pool, by := skillPool(t)
	ctx := context.Background()
	repo := NewSkillRepository(pool)
	slug := uniqueSlug()
	a, err := repo.CreateProposal(ctx, proposal(by, slug))
	if err != nil {
		t.Fatal(err)
	}
	b, err := repo.CreateProposal(ctx, proposal(by, slug))
	if err != nil {
		t.Fatal(err)
	}
	if a.ID != b.ID || a.ID == uuid.Nil {
		t.Fatalf("ids %s and %s, want the same row", a.ID, b.ID)
	}
	var n int
	_ = pool.QueryRow(ctx, `SELECT count(*) FROM skills WHERE slug=$1`, slug).Scan(&n)
	if n != 1 {
		t.Fatalf("rows = %d, want 1", n)
	}
	if got, err := repo.FindBySlug(ctx, slug); err != nil || got.ID != a.ID || got.Status != entity.SkillPending {
		t.Fatalf("FindBySlug = %+v, %v", got, err)
	}
	if _, err := repo.FindBySlug(ctx, uniqueSlug()); !errors.Is(err, ErrNotFound) {
		t.Fatalf("missing slug err = %v, want ErrNotFound", err)
	}
}

func TestSkillRepo_ListActive_HidesPending(t *testing.T) {
	pool, by := skillPool(t)
	ctx := context.Background()
	repo := NewSkillRepository(pool)
	p, err := repo.CreateProposal(ctx, proposal(by, uniqueSlug()))
	if err != nil {
		t.Fatal(err)
	}
	all, err := repo.ListActive(ctx)
	if err != nil || len(all) == 0 {
		t.Fatalf("ListActive = %d, %v", len(all), err)
	}
	for _, s := range all {
		if s.ID == p.ID {
			t.Fatal("pending proposal listed in the public catalog")
		}
		if s.Status != entity.SkillApproved {
			t.Fatalf("%s status %q", s.Slug, s.Status)
		}
	}
	if n, err := repo.CountPendingBy(ctx, by); err != nil || n != 1 {
		t.Fatalf("CountPendingBy = %d, %v; want 1", n, err)
	}
}

func TestSkillRepo_GetUsableByIDs_PendingYesRejectedNo(t *testing.T) {
	pool, by := skillPool(t)
	ctx := context.Background()
	repo := NewSkillRepository(pool)
	pending, _ := repo.CreateProposal(ctx, proposal(by, uniqueSlug()))
	rejected, _ := repo.CreateProposal(ctx, proposal(by, uniqueSlug()))
	if err := repo.SetReviewed(ctx, rejected.ID, entity.SkillRejected, rejected.Slug, rejected.Name, rejected.Category, nil, by, time.Now()); err != nil {
		t.Fatal(err)
	}
	got, err := repo.GetUsableByIDs(ctx, []uuid.UUID{pending.ID, rejected.ID})
	if err != nil || len(got) != 1 || got[0].ID != pending.ID {
		t.Fatalf("GetUsableByIDs = %+v, %v; want only the pending one", got, err)
	}
}

func TestSkillRepo_MoveProfileSkills_KeepsTargetRow(t *testing.T) {
	pool, by := skillPool(t)
	ctx := context.Background()
	repo := NewSkillRepository(pool)
	from, _ := repo.CreateProposal(ctx, proposal(by, uniqueSlug()))
	to, _ := repo.CreateProposal(ctx, proposal(by, uniqueSlug()))
	other := newSkillProfile(t, pool)
	// by has both (target at expert/5), other has only the proposal.
	if err := repo.ReplaceProfileSkills(ctx, by, []entity.ProfileSkill{{SkillID: from.ID, Level: "beginner", Years: 1}, {SkillID: to.ID, Level: "expert", Years: 5}}); err != nil {
		t.Fatal(err)
	}
	if err := repo.ReplaceProfileSkills(ctx, other, []entity.ProfileSkill{{SkillID: from.ID, Level: "intermediate", Years: 2}}); err != nil {
		t.Fatal(err)
	}
	using, err := repo.ProfilesUsing(ctx, from.ID)
	if err != nil || len(using) != 2 {
		t.Fatalf("ProfilesUsing = %v, %v; want 2", using, err)
	}
	if err := repo.MoveProfileSkills(ctx, from.ID, to.ID); err != nil {
		t.Fatal(err)
	}
	got, err := repo.ListByProfileIDs(ctx, []uuid.UUID{by, other})
	if err != nil {
		t.Fatal(err)
	}
	if len(got[by]) != 1 || got[by][0].SkillID != to.ID || got[by][0].Level != "expert" || got[by][0].Years != 5 {
		t.Fatalf("by = %+v, want one target row at expert/5", got[by])
	}
	if len(got[other]) != 1 || got[other][0].SkillID != to.ID || got[other][0].Level != "intermediate" {
		t.Fatalf("other = %+v, want the moved row", got[other])
	}
	if err := repo.DeleteProfileSkills(ctx, to.ID); err != nil {
		t.Fatal(err)
	}
	if using, _ := repo.ProfilesUsing(ctx, to.ID); len(using) != 0 {
		t.Fatalf("after delete %v", using)
	}
}

func TestSkillRepo_ListByProfileIDs_CarriesStatus(t *testing.T) {
	pool, by := skillPool(t)
	ctx := context.Background()
	repo := NewSkillRepository(pool)
	p, _ := repo.CreateProposal(ctx, proposal(by, uniqueSlug()))
	if err := repo.ReplaceProfileSkills(ctx, by, []entity.ProfileSkill{{SkillID: p.ID}}); err != nil {
		t.Fatal(err)
	}
	got, err := repo.ListByProfileIDs(ctx, []uuid.UUID{by})
	if err != nil || len(got[by]) != 1 || got[by][0].Status != entity.SkillPending {
		t.Fatalf("got %+v, %v", got[by], err)
	}
	queue, err := repo.ListProposals(ctx, 50)
	if err != nil {
		t.Fatal(err)
	}
	found := false
	for _, q := range queue {
		if q.ID == p.ID {
			found = true
			if q.UsedBy != 1 || q.ProposerUsername == "" {
				t.Fatalf("queue row %+v", q)
			}
		}
	}
	if !found {
		t.Fatal("proposal missing from the queue")
	}
	// GetForUpdate needs a transaction in real use; a plain query still reads the row.
	if s, err := repo.GetForUpdate(ctx, p.ID); err != nil || s.Status != entity.SkillPending {
		t.Fatalf("GetForUpdate = %+v, %v", s, err)
	}
}

func TestMigration_SkillProposals_PermissionSeeded(t *testing.T) {
	pool, _ := skillPool(t)
	var roles []string
	err := pool.QueryRow(context.Background(), `SELECT array_agg(r.code::text ORDER BY r.code)
		FROM role_permissions rp JOIN roles r ON r.id = rp.role_id JOIN permissions p ON p.id = rp.permission_id
		WHERE p.code = 'SKILL_CATALOG_MANAGE_ALL'`).Scan(&roles)
	if err != nil || len(roles) != 2 || roles[0] != "ADMIN" || roles[1] != "SUPER_ADMIN" {
		t.Fatalf("roles = %v, %v", roles, err)
	}
}
