package handler

import (
	"encoding/json"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/usecase"
)

// asAdmin stands in for requireAuth + RequirePermission: it sets the reviewer like the JWT middleware.
func asAdmin(id uuid.UUID) fiber.Handler {
	return func(c *fiber.Ctx) error {
		c.Locals("rbac.account_id", id)
		return c.Next()
	}
}

func skillAdminApp(uc *usecase.ProfileUsecase, guard fiber.Handler) *fiber.App {
	app := fiber.New()
	NewSkillAdminHandler(uc).Register(app.Group("/api/v1"), guard)
	return app
}

func skillCall(t *testing.T, app *fiber.App, method, path, body string) (int, map[string]any) {
	t.Helper()
	req := httptest.NewRequest(method, path, strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	resp, err := app.Test(req)
	if err != nil {
		t.Fatal(err)
	}
	var env map[string]any
	_ = json.NewDecoder(resp.Body).Decode(&env)
	return resp.StatusCode, env
}

func TestSkillAdmin_NoPermission_403(t *testing.T) {
	deny := func(c *fiber.Ctx) error { return Fail(c, fiber.StatusForbidden, "FORBIDDEN", "missing permission") }
	app := skillAdminApp(nil, deny) // refused before the usecase runs
	if code, _ := skillCall(t, app, "GET", "/api/v1/admin/skills/proposals", ""); code != 403 {
		t.Fatalf("queue %d, want 403", code)
	}
	if code, _ := skillCall(t, app, "POST", "/api/v1/admin/skills/"+uuid.NewString()+"/review", `{"action":"approve"}`); code != 403 {
		t.Fatalf("review %d, want 403", code)
	}
}

func TestSkillAdmin_Review_BadAction_400(t *testing.T) {
	_, uc, _ := skillDB(t)
	app := skillAdminApp(uc, asAdmin(uuid.New()))
	if code, env := skillCall(t, app, "POST", "/api/v1/admin/skills/"+uuid.NewString()+"/review", `{"action":"delete"}`); code != 400 {
		t.Fatalf("%d %v", code, env)
	}
	if code, _ := skillCall(t, app, "POST", "/api/v1/admin/skills/not-a-uuid/review", `{"action":"approve"}`); code != 400 {
		t.Fatalf("bad id %d, want 400", code)
	}
}

func TestSkillAdmin_Queue_ListsPendingAndApproves(t *testing.T) {
	pool, uc, freelancerID := skillDB(t)
	reviewerID := skillAccount(t, pool)
	name := uniqueName()
	code, env := postProposal(t, proposeApp(uc), freelancerID.String(), `{"name":"`+name+`","category":"frontend"}`)
	if code != 201 {
		t.Fatalf("propose %d %v", code, env)
	}
	id := env["data"].(map[string]any)["id"].(string)

	app := skillAdminApp(uc, asAdmin(reviewerID))
	code, env = skillCall(t, app, "GET", "/api/v1/admin/skills/proposals?limit=200", "")
	pending, _ := env["data"].(map[string]any)["pending"].([]any)
	found := false
	for _, p := range pending {
		row := p.(map[string]any)
		if row["id"] == id {
			found = row["name"] == name && row["proposer_username"] != "" && row["status"] == "pending"
		}
	}
	if code != 200 || !found {
		t.Fatalf("queue %d, found=%v %v", code, found, env)
	}

	if code, env = skillCall(t, app, "POST", "/api/v1/admin/skills/"+id+"/review", `{"action":"approve"}`); code != 200 {
		t.Fatalf("approve %d %v", code, env)
	}
	if code, env = skillCall(t, app, "POST", "/api/v1/admin/skills/"+id+"/review", `{"action":"reject"}`); code != 409 {
		t.Fatalf("second review %d %v, want 409 SKILL_NOT_PENDING", code, env)
	}
	var status string
	_ = pool.QueryRow(t.Context(), `SELECT status FROM skills WHERE id=$1`, id).Scan(&status)
	if status != "approved" {
		t.Fatalf("db status %q", status)
	}
}
