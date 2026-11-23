package handler

import (
	"context"
	"os"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/repository"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/usecase"
)

func TestJobStatsHandler_NoIdentity_401(t *testing.T) {
	if code, _ := do(t, newApp(New(nil, nil, nil, nil, nil)), "GET", "/api/v1/me/job-stats", "", nil); code != 401 {
		t.Fatalf("%d", code)
	}
}

func TestJobStatsHandler_BadRange_400Validation(t *testing.T) {
	app := newApp(New(nil, nil, nil, nil, nil))
	h := signed(uuid.NewString(), "FREELANCER")
	for _, q := range []string{"?from=2026-11-02T00:00:00Z&to=2026-11-01T00:00:00Z", "?all=true&from=2026-01-01T00:00:00Z"} {
		if code, env := do(t, app, "GET", "/api/v1/me/job-stats"+q, "", h); code != 400 || errCode(env) != "VALIDATION_ERROR" {
			t.Fatalf("%s: %d %v", q, code, env)
		}
	}
}

func TestJobStatsHandler_Valid_200Envelope(t *testing.T) {
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		t.Skip("TEST_DATABASE_URL not set")
	}
	pool, err := pgxpool.New(context.Background(), url)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	h := New(nil, nil, nil, nil, nil)
	h.Contracts = usecase.NewContractUsecase(repository.NewStore(pool))
	code, env := do(t, newApp(h), "GET", "/api/v1/me/job-stats?all=true", "", signed(uuid.NewString(), "CLIENT"))
	data, _ := env["data"].(map[string]any)
	if code != 200 || data["as_of"] == nil || data["monthly"] == nil || data["client"] == nil || data["freelancer"] == nil {
		t.Fatalf("%d %v", code, env)
	}
}
