package handler

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"testing"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/repository"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/usecase"
)

// toursApp wires /me with real repositories; the account comes from a test header.
func toursApp(pool *pgxpool.Pool) *fiber.App {
	app := fiber.New()
	requireAuth := func(c *fiber.Ctx) error {
		if id := c.Get("X-Test-Account"); id != "" {
			c.Locals("rbac.account_id", uuid.MustParse(id))
		}
		return c.Next()
	}
	next := func(c *fiber.Ctx) error { return c.Next() }
	accounts := repository.NewAccountRepository(pool)
	NewMeHandler(accounts, usecase.NewRBACUsecase(accounts, repository.NewRBACRepository(pool)), repository.NewWalletRepository(pool),
		usecase.NewOnboardingUsecase(repository.NewTx(pool), time.Now), usecase.NewTourUsecase(accounts), usecase.NewTermsUsecase(accounts, time.Now),
		usecase.NewAccountDeletionUsecase(repository.NewTx(pool), accounts, repository.NewRBACRepository(pool), nil, time.Now)).
		Register(app.Group("/api/v1"), requireAuth, func(RouteLimit) fiber.Handler { return next })
	return app
}

func newTourAccount(t *testing.T) (*fiber.App, string) {
	t.Helper()
	raw := os.Getenv("TEST_DATABASE_URL")
	if raw == "" {
		raw = os.Getenv("PROFILE_TEST_DATABASE_URL")
	}
	if raw == "" {
		if os.Getenv("CI") != "" {
			t.Fatal("TEST_DATABASE_URL not set: disposable migrated DB required")
		}
		t.Skip("TEST_DATABASE_URL not set: disposable migrated DB required")
	}
	ctx := context.Background()
	pool, err := pgxpool.New(ctx, raw)
	if err != nil {
		t.Fatal(err)
	}
	id := uuid.New()
	if err := repository.NewAccountRepository(pool).Create(ctx, &entity.Account{ID: id, Username: "t" + id.String()[:8], Email: id.String() + "@example.com"}); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		for _, q := range []string{`DELETE FROM account_roles WHERE account_id=$1`, `DELETE FROM accounts WHERE id=$1`} {
			_, _ = pool.Exec(ctx, q, id)
		}
		pool.Close()
	})
	return toursApp(pool), id.String()
}

func callMe(t *testing.T, app *fiber.App, method, path, account string) (int, map[string]any) {
	t.Helper()
	req := httptest.NewRequest(method, path, nil)
	if account != "" {
		req.Header.Set("X-Test-Account", account)
	}
	resp, err := app.Test(req)
	if err != nil {
		t.Fatal(err)
	}
	var env map[string]any
	_ = json.NewDecoder(resp.Body).Decode(&env)
	return resp.StatusCode, env
}

func toursSeen(t *testing.T, v any) string {
	t.Helper()
	raw, _ := json.Marshal(v)
	return string(raw)
}

func TestMeHandler_Tours_Valid_Returns200WithList(t *testing.T) {
	app, id := newTourAccount(t)
	status, env := callMe(t, app, http.MethodPut, "/api/v1/me/tours/main", id)
	data, _ := env["data"].(map[string]any)
	if status != http.StatusOK || toursSeen(t, data["tours_seen"]) != `["main"]` {
		t.Fatalf("status %d %v; want 200 [main]", status, env)
	}
}

func TestMeHandler_Tours_SamePutTwice_KeepsOneEntry(t *testing.T) {
	app, id := newTourAccount(t)
	callMe(t, app, http.MethodPut, "/api/v1/me/tours/main", id)
	status, env := callMe(t, app, http.MethodPut, "/api/v1/me/tours/main", id)
	data, _ := env["data"].(map[string]any)
	if status != http.StatusOK || toursSeen(t, data["tours_seen"]) != `["main"]` {
		t.Fatalf("status %d %v; want 200 [main]", status, env)
	}
}

func TestMeHandler_Tours_UnknownID_Returns400(t *testing.T) {
	app, id := newTourAccount(t)
	status, env := callMe(t, app, http.MethodPut, "/api/v1/me/tours/nope", id)
	if status != http.StatusBadRequest || errorCode(env) != "UNKNOWN_TOUR" {
		t.Fatalf("status %d %v; want 400 UNKNOWN_TOUR", status, env)
	}
}

func TestMeHandler_Tours_NoAccount_Returns401(t *testing.T) {
	app, _ := newTourAccount(t)
	if status, env := callMe(t, app, http.MethodPut, "/api/v1/me/tours/main", ""); status != http.StatusUnauthorized {
		t.Fatalf("status %d %v; want 401", status, env)
	}
}

func TestMeHandler_Me_IncludesToursSeen(t *testing.T) {
	app, id := newTourAccount(t)
	seenInMe := func() string {
		status, env := callMe(t, app, http.MethodGet, "/api/v1/me", id)
		if status != http.StatusOK {
			t.Fatalf("GET /me status %d %v", status, env)
		}
		data, _ := env["data"].(map[string]any)
		acct, _ := data["account"].(map[string]any)
		return toursSeen(t, acct["tours_seen"])
	}
	if got := seenInMe(); got != `[]` {
		t.Fatalf("fresh account tours_seen %s; want []", got)
	}
	callMe(t, app, http.MethodPut, "/api/v1/me/tours/wallet", id)
	if got := seenInMe(); got != `["wallet"]` {
		t.Fatalf("tours_seen %s; want [wallet]", got)
	}
}
