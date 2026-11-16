package handler

import (
	"context"
	"encoding/json"
	"net/http/httptest"
	"os"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/repository"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/usecase"
)

// skillDB is a disposable migrated DB (PROFILE_TEST_DATABASE_URL) with one fresh freelancer.
func skillDB(t *testing.T) (*pgxpool.Pool, *usecase.ProfileUsecase, uuid.UUID) {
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
	id := skillAccount(t, pool)
	t.Cleanup(pool.Close)
	uc := usecase.NewProfileUsecase(usecase.ProfileDeps{Profiles: repository.NewProfileRepository(pool), Skills: repository.NewSkillRepository(pool), Tx: repository.NewTx(pool)})
	return pool, uc, id
}

func skillAccount(t *testing.T, pool *pgxpool.Pool) uuid.UUID {
	t.Helper()
	ctx := context.Background()
	id := uuid.New()
	if _, err := pool.Exec(ctx, `INSERT INTO accounts(id,username,email) VALUES($1,$2,$3)`, id, id.String(), id.String()+"@example.com"); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `INSERT INTO profiles(id,username) VALUES($1,$2)`, id, id.String()); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_, _ = pool.Exec(ctx, `DELETE FROM profile_skills WHERE profile_id=$1 OR skill_id IN (SELECT id FROM skills WHERE proposed_by=$1)`, id)
		_, _ = pool.Exec(ctx, `UPDATE skills SET merged_into=NULL WHERE proposed_by=$1`, id)
		_, _ = pool.Exec(ctx, `DELETE FROM skills WHERE proposed_by=$1`, id)
		_, _ = pool.Exec(ctx, `DELETE FROM auth_outbox WHERE payload->>'account_id'=$1`, id.String())
		_, _ = pool.Exec(ctx, `DELETE FROM accounts WHERE id=$1`, id)
	})
	return id
}

func signedAs(account, roles string) map[string]string {
	s, ts := goauth.NewHeaderSigner("hmac"), time.Now()
	return map[string]string{goauth.HeaderUserID: account, goauth.HeaderUserRoles: roles,
		goauth.HeaderInternalTimestamp: strconv.FormatInt(ts.Unix(), 10),
		goauth.HeaderInternalSignature: s.Sign(account, "", roles, "", ts)}
}

func proposeApp(uc *usecase.ProfileUsecase) *fiber.App {
	app := fiber.New()
	auth := goauth.InternalAuth("hmac")
	NewProfileHandler(uc, nil, nil, nil).Register(app.Group("/api/v1"), auth, goauth.InternalAuth("hmac", goauth.InternalAuthOptions{Optional: true}), auth)
	return app
}

func postProposal(t *testing.T, app *fiber.App, account, body string) (int, map[string]any) {
	t.Helper()
	req := httptest.NewRequest("POST", "/api/v1/profiles/me/skills/proposals", strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	for k, v := range signedAs(account, "FREELANCER") {
		req.Header.Set(k, v)
	}
	resp, err := app.Test(req)
	if err != nil {
		t.Fatal(err)
	}
	var env map[string]any
	_ = json.NewDecoder(resp.Body).Decode(&env)
	return resp.StatusCode, env
}

func uniqueName() string { return "Skill" + strings.ReplaceAll(uuid.NewString()[:8], "-", "") }

func TestPostSkillProposal_Created201(t *testing.T) {
	_, uc, id := skillDB(t)
	name := uniqueName()
	code, env := postProposal(t, proposeApp(uc), id.String(), `{"name":"`+name+`","category":"frontend"}`)
	data, _ := env["data"].(map[string]any)
	if code != 201 || data["status"] != "pending" || data["name"] != name || data["category"] != "frontend" || data["id"] == "" {
		t.Fatalf("%d %v", code, env)
	}
}

func TestPostSkillProposal_Existing200(t *testing.T) {
	_, uc, id := skillDB(t)
	code, env := postProposal(t, proposeApp(uc), id.String(), `{"name":"react","category":"frontend"}`) // seeded catalog skill
	data, _ := env["data"].(map[string]any)
	if code != 200 || data["status"] != "approved" {
		t.Fatalf("%d %v", code, env)
	}
}

func TestPostSkillProposal_Limit429(t *testing.T) {
	_, uc, id := skillDB(t)
	app := proposeApp(uc)
	for i := 0; i < 5; i++ {
		if code, env := postProposal(t, app, id.String(), `{"name":"`+uniqueName()+`","category":"frontend"}`); code != 201 {
			t.Fatalf("proposal %d: %d %v", i, code, env)
		}
	}
	code, env := postProposal(t, app, id.String(), `{"name":"`+uniqueName()+`","category":"frontend"}`)
	errObj, _ := env["error"].(map[string]any)
	if code != 429 || errObj["code"] != "SKILL_PROPOSAL_LIMIT" {
		t.Fatalf("%d %v", code, env)
	}
}

func TestPostSkillProposal_BadName400(t *testing.T) {
	_, uc, id := skillDB(t)
	code, env := postProposal(t, proposeApp(uc), id.String(), `{"name":"<b>","category":"frontend"}`)
	if code != 400 {
		t.Fatalf("%d %v", code, env)
	}
}
