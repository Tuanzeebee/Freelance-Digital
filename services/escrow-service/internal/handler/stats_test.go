package handler

import (
	"context"
	"os"
	"testing"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/repository"
	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/usecase"
)

func TestEscrowStatsHandler_NoIdentity_401(t *testing.T) {
	if code, _ := do(t, newApp(false, nil), "GET", "/api/v1/me/escrow-stats", "", nil); code != 401 {
		t.Fatalf("%d", code)
	}
}

func TestEscrowStatsHandler_BadRange_400Validation(t *testing.T) {
	app := newApp(false, nil)
	h := signed(uuid.NewString(), "CLIENT", "")
	for _, q := range []string{"?from=2026-11-02T00:00:00Z&to=2026-11-01T00:00:00Z",
		"?all=true&from=2026-01-01T00:00:00Z", "?limit=501"} {
		if code, env := do(t, app, "GET", "/api/v1/me/escrow-stats"+q, "", h); code != 400 || errCode(env) != "VALIDATION_ERROR" {
			t.Fatalf("%s: %d %v", q, code, env)
		}
	}
}

func TestEscrowStatsHandler_Valid_200Envelope(t *testing.T) {
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		t.Skip("TEST_DATABASE_URL not set")
	}
	pool, err := pgxpool.New(context.Background(), url)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	app := fiber.New()
	(&Handler{Orders: usecase.NewOrderUsecase(repository.NewStore(pool), nil, usecase.OrderSettings{})}).
		Register(app, goauth.InternalAuth("hmac"))
	code, env := do(t, app, "GET", "/api/v1/me/escrow-stats?all=true", "", signed(uuid.NewString(), "CLIENT", ""))
	data, _ := env["data"].(map[string]any)
	if code != 200 || data["recent_total"] != float64(0) || data["recent"] == nil || data["monthly"] == nil {
		t.Fatalf("%d %v", code, env)
	}
	if _, err := time.Parse(time.RFC3339, data["as_of"].(string)); err != nil {
		t.Fatalf("as_of: %v", data["as_of"])
	}
}
