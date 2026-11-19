package handler

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/repository"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/usecase"
)

const validOnboardingBody = `{"persona":"freelancer","source":"youtube","domains":["web3_blockchain","ui_ux_design"],"primary_goal":"smart_escrow"}`

// onboardingApp wires /me against pool (nil when the case never reaches the
// DB). The account comes from a test header, standing in for the JWT check.
func onboardingApp(pool *pgxpool.Pool) *fiber.App {
	app := fiber.New()
	requireAuth := func(c *fiber.Ctx) error {
		if id := c.Get("X-Test-Account"); id != "" {
			c.Locals("rbac.account_id", uuid.MustParse(id))
		}
		return c.Next()
	}
	next := func(c *fiber.Ctx) error { return c.Next() }
	var accounts repository.AccountRepository
	var rbac repository.RBACRepository
	var tx repository.Tx
	if pool != nil {
		accounts, rbac, tx = repository.NewAccountRepository(pool), repository.NewRBACRepository(pool), repository.NewTx(pool)
	}
	NewMeHandler(accounts, usecase.NewRBACUsecase(accounts, rbac), nil, usecase.NewOnboardingUsecase(tx, time.Now), usecase.NewTourUsecase(accounts), usecase.NewTermsUsecase(accounts, time.Now),
		usecase.NewAccountDeletionUsecase(tx, accounts, rbac, nil, time.Now)).
		Register(app.Group("/api/v1"), requireAuth, func(RouteLimit) fiber.Handler { return next })
	return app
}

func putOnboarding(t *testing.T, app *fiber.App, account, body string) (int, map[string]any) {
	t.Helper()
	req := httptest.NewRequest(http.MethodPut, "/api/v1/me/onboarding", strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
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

func errorCode(env map[string]any) string {
	e, _ := env["error"].(map[string]any)
	code, _ := e["code"].(string)
	return code
}

// newOnboardingAccount needs a disposable migrated DB (roles seeded by 0001).
func newOnboardingAccount(t *testing.T) (*pgxpool.Pool, uuid.UUID) {
	t.Helper()
	raw := os.Getenv("PROFILE_TEST_DATABASE_URL")
	if raw == "" {
		// CI=true (GitHub Actions): a missing service is a failure, not a skip.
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
	id := uuid.New()
	if err := repository.NewAccountRepository(pool).Create(ctx, &entity.Account{ID: id, Username: "h" + id.String()[:8], Email: id.String() + "@example.com"}); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		for _, q := range []string{`DELETE FROM account_onboarding WHERE account_id=$1`, `DELETE FROM account_roles WHERE account_id=$1`, `DELETE FROM accounts WHERE id=$1`} {
			_, _ = pool.Exec(ctx, q, id)
		}
		pool.Close()
	})
	return pool, id
}

func TestMeHandler_Onboarding_Valid_Returns200WithTimestampAndRoles(t *testing.T) {
	pool, id := newOnboardingAccount(t)
	status, env := putOnboarding(t, onboardingApp(pool), id.String(), validOnboardingBody)
	if status != http.StatusOK {
		t.Fatalf("status %d %v", status, env)
	}
	data, _ := env["data"].(map[string]any)
	if at, _ := data["onboarding_completed_at"].(string); at == "" {
		t.Fatalf("no onboarding_completed_at in %v", data)
	}
	raw, _ := json.Marshal(data["roles"])
	if !strings.Contains(string(raw), `"BOTH"`) {
		t.Fatalf("roles %s; want BOTH", raw)
	}
}

func TestMeHandler_Onboarding_SecondSubmit_Returns409(t *testing.T) {
	pool, id := newOnboardingAccount(t)
	app := onboardingApp(pool)
	if status, env := putOnboarding(t, app, id.String(), validOnboardingBody); status != http.StatusOK {
		t.Fatalf("first submit %d %v", status, env)
	}
	status, env := putOnboarding(t, app, id.String(), validOnboardingBody)
	if status != http.StatusConflict || errorCode(env) != "ONBOARDING_ALREADY_DONE" {
		t.Fatalf("second submit %d %v; want 409 ONBOARDING_ALREADY_DONE", status, env)
	}
}

func TestMeHandler_Onboarding_BadSource_Returns400(t *testing.T) {
	body := strings.Replace(validOnboardingBody, "youtube", "radio", 1)
	status, env := putOnboarding(t, onboardingApp(nil), uuid.NewString(), body)
	if status != http.StatusBadRequest || errorCode(env) != "VALIDATION_ERROR" {
		t.Fatalf("%d %v; want 400 VALIDATION_ERROR", status, env)
	}
}

func TestMeHandler_Onboarding_MalformedJSON_Returns400(t *testing.T) {
	status, env := putOnboarding(t, onboardingApp(nil), uuid.NewString(), `{"persona":`)
	if status != http.StatusBadRequest || errorCode(env) != "VALIDATION_ERROR" {
		t.Fatalf("%d %v; want 400 VALIDATION_ERROR", status, env)
	}
}

func TestMeHandler_Onboarding_NoAccount_Returns401(t *testing.T) {
	status, env := putOnboarding(t, onboardingApp(nil), "", validOnboardingBody)
	if status != http.StatusUnauthorized || errorCode(env) != "UNAUTHENTICATED" {
		t.Fatalf("%d %v; want 401 UNAUTHENTICATED", status, env)
	}
}
