package handler

import (
	"context"
	"testing"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/repository"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/usecase"
)

// banAccounts implements only what the ban usecase calls; any other method panics.
type banAccounts struct {
	repository.AccountRepository
	banned map[uuid.UUID]bool
}

type banRefresh struct {
	repository.RefreshTokenRepository
}

func (banRefresh) RevokeAllForAccount(context.Context, uuid.UUID) error { return nil }

func newBanAccounts(ids ...uuid.UUID) *banAccounts {
	b := &banAccounts{banned: map[uuid.UUID]bool{}}
	for _, id := range ids {
		b.banned[id] = false
	}
	return b
}

func (b *banAccounts) GetByID(_ context.Context, id uuid.UUID) (*entity.Account, error) {
	banned, ok := b.banned[id]
	if !ok {
		return nil, repository.ErrNotFound
	}
	return &entity.Account{ID: id, IsBanned: banned}, nil
}

func (b *banAccounts) SetBanned(_ context.Context, id uuid.UUID, banned bool, _ string, _ *time.Time) error {
	b.banned[id] = banned
	return nil
}

func (b *banAccounts) WithinTx(_ context.Context, fn func(r repository.Repos) error) error {
	return fn(repository.Repos{Accounts: b, Refresh: banRefresh{}})
}

type banRoles map[uuid.UUID][]string

func (b banRoles) AccountRoles(_ context.Context, id uuid.UUID) ([]entity.Role, error) {
	out := []entity.Role{}
	for _, c := range b[id] {
		out = append(out, entity.Role{Code: c})
	}
	return out, nil
}

// banApp wires the ban routes on a usecase backed by in-memory accounts; the
// X-Test-Account header stands in for the JWT.
func banApp(t *testing.T) (*fiber.App, uuid.UUID, uuid.UUID, uuid.UUID) {
	t.Helper()
	admin, user, staff := uuid.New(), uuid.New(), uuid.New()
	accts := newBanAccounts(admin, user, staff)
	roles := banRoles{admin: {"ADMIN"}, user: {"CLIENT"}, staff: {"MODERATOR"}}
	uc := usecase.NewAdminUserUsecase(accts, roles, accts, nil, time.Now)
	app := fiber.New()
	guard := func(c *fiber.Ctx) error {
		if id := c.Get("X-Test-Account"); id != "" {
			c.Locals("rbac.account_id", uuid.MustParse(id))
		}
		return c.Next()
	}
	NewAdminUserHandler(uc).Register(app.Group("/api/v1"), guard)
	return app, admin, user, staff
}

func TestAdminUserHandler_BanAndUnban(t *testing.T) {
	app, admin, user, _ := banApp(t)
	h := map[string]string{"X-Test-Account": admin.String()}
	st, env := adminCall(t, app, "POST", "/api/v1/admin/users/"+user.String()+"/ban", `{"reason":"spam"}`, h)
	data, _ := env["data"].(map[string]any)
	if st != 200 || data["is_banned"] != true || data["account_id"] != user.String() {
		t.Fatalf("ban %d %v", st, env)
	}
	st, env = adminCall(t, app, "POST", "/api/v1/admin/users/"+user.String()+"/unban", ``, h)
	data, _ = env["data"].(map[string]any)
	if st != 200 || data["is_banned"] != false {
		t.Fatalf("unban %d %v", st, env)
	}
}

func TestAdminUserHandler_Ban_Errors(t *testing.T) {
	app, admin, user, staff := banApp(t)
	h := map[string]string{"X-Test-Account": admin.String()}
	past := time.Now().Add(-time.Hour).Format(time.RFC3339)
	for name, c := range map[string]struct {
		target, body string
		status       int
		code         string
	}{
		"Self":         {admin.String(), `{"reason":"x"}`, 400, "CANNOT_BAN_SELF"},
		"Staff":        {staff.String(), `{"reason":"x"}`, 403, "PROTECTED_ACCOUNT"},
		"Unknown":      {uuid.NewString(), `{"reason":"x"}`, 404, "NOT_FOUND"},
		"EmptyReason":  {user.String(), `{"reason":"  "}`, 400, "VALIDATION_ERROR"},
		"PastUntil":    {user.String(), `{"reason":"x","until":"` + past + `"}`, 400, "VALIDATION_ERROR"},
		"BadUntil":     {user.String(), `{"reason":"x","until":"tomorrow"}`, 400, "VALIDATION_ERROR"},
		"BadAccountID": {"not-a-uuid", `{"reason":"x"}`, 400, "VALIDATION_ERROR"},
	} {
		st, env := adminCall(t, app, "POST", "/api/v1/admin/users/"+c.target+"/ban", c.body, h)
		if st != c.status || errCode(env) != c.code {
			t.Errorf("%s: %d %v, want %d %s", name, st, env, c.status, c.code)
		}
	}
}
