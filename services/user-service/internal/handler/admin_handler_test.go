package handler

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/repository"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/usecase"
)

type adminFakeStore struct {
	updateErr error
	deleteErr error
}

func (adminFakeStore) LoadCatalog(context.Context) ([]repository.CatalogColumn, error) {
	return []repository.CatalogColumn{
		{Table: "users", Column: "id", DataType: "uuid"},
		{Table: "users", Column: "email", DataType: "text"},
	}, nil
}

func (adminFakeStore) RunQuery(context.Context, string, []any) ([][]*string, error) {
	n := "7"
	return [][]*string{{&n}}, nil
}

func (adminFakeStore) ListDashboards(context.Context) ([]entity.Dashboard, error) {
	return []entity.Dashboard{{ID: uuid.New(), Name: "x", Version: 1, Widgets: []entity.Widget{}}}, nil
}

func (adminFakeStore) CreateDashboard(_ context.Context, name string, _ json.RawMessage, _ uuid.UUID) (entity.Dashboard, error) {
	return entity.Dashboard{ID: uuid.New(), Name: name, Version: 1}, nil
}

func (f adminFakeStore) UpdateDashboard(_ context.Context, id uuid.UUID, v int, name string, _ json.RawMessage) (entity.Dashboard, error) {
	if f.updateErr != nil {
		return entity.Dashboard{}, f.updateErr
	}
	return entity.Dashboard{ID: id, Name: name, Version: v + 1}, nil
}

func (f adminFakeStore) DeleteDashboard(context.Context, uuid.UUID) error { return f.deleteErr }

func (adminFakeStore) GetDashboard(context.Context, uuid.UUID) (entity.Dashboard, error) {
	return entity.Dashboard{}, repository.ErrNotFound
}

type captureAudit struct {
	mu   sync.Mutex
	logs []entity.AuditLog
}

func (c *captureAudit) Insert(_ context.Context, l *entity.AuditLog) error {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.logs = append(c.logs, *l)
	return nil
}

func (c *captureAudit) EnsurePartitions(context.Context, int) (int, error) { return 0, nil }

// adminApp wires the admin routes; X-Test-Deny stands in for a failed
// permission check, X-Test-Account for the JWT.
func adminApp(store adminFakeStore, audit *usecase.AuditWriter) *fiber.App {
	app := fiber.New()
	guard := func(c *fiber.Ctx) error {
		if c.Get("X-Test-Deny") != "" {
			return Fail(c, fiber.StatusForbidden, "FORBIDDEN", "missing permission")
		}
		if id := c.Get("X-Test-Account"); id != "" {
			c.Locals("rbac.account_id", uuid.MustParse(id))
		}
		return c.Next()
	}
	NewAdminHandler(usecase.NewAdminQueryUsecase(store, time.Now), audit).Register(app.Group("/api/v1"), guard)
	return app
}

func adminCall(t *testing.T, app *fiber.App, method, path, body string, headers map[string]string) (int, map[string]any) {
	t.Helper()
	req := httptest.NewRequest(method, path, strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-Test-Account", uuid.NewString())
	for k, v := range headers {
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

func errCode(env map[string]any) string {
	e, _ := env["error"].(map[string]any)
	s, _ := e["code"].(string)
	return s
}

func TestAdminHandler_Routes_NonAdmin_403(t *testing.T) {
	app := adminApp(adminFakeStore{}, nil)
	for _, r := range [][2]string{{"GET", "/api/v1/admin/datasets"}, {"POST", "/api/v1/admin/query"},
		{"GET", "/api/v1/admin/dashboards"}, {"POST", "/api/v1/admin/dashboards"},
		{"PUT", "/api/v1/admin/dashboards/" + uuid.NewString()}, {"DELETE", "/api/v1/admin/dashboards/" + uuid.NewString()}} {
		if st, _ := adminCall(t, app, r[0], r[1], `{}`, map[string]string{"X-Test-Deny": "1"}); st != 403 {
			t.Errorf("%s %s: %d, want 403", r[0], r[1], st)
		}
	}
}

func TestAdminHandler_Routes_DoNotGuardOtherAdminPaths(t *testing.T) {
	app := fiber.New()
	api := app.Group("/api/v1")
	NewAdminHandler(usecase.NewAdminQueryUsecase(adminFakeStore{}, time.Now), nil).
		Register(api, func(c *fiber.Ctx) error { return Fail(c, 403, "FORBIDDEN", "no") })
	api.Get("/admin/kyc", func(c *fiber.Ctx) error { return c.SendStatus(200) })
	if st, _ := adminCall(t, app, "GET", "/api/v1/admin/kyc", "", nil); st != 200 {
		t.Fatalf("the admin guard leaked onto /admin/kyc: %d", st)
	}
}

func TestAdminHandler_Datasets_OK(t *testing.T) {
	st, env := adminCall(t, adminApp(adminFakeStore{}, nil), "GET", "/api/v1/admin/datasets", "", nil)
	data, _ := env["data"].(map[string]any)
	ds, _ := data["datasets"].([]any)
	if st != 200 || len(ds) != 1 {
		t.Fatalf("%d %v", st, env)
	}
}

func TestAdminHandler_Query_OK_ReturnsEnvelope(t *testing.T) {
	st, env := adminCall(t, adminApp(adminFakeStore{}, nil), "POST", "/api/v1/admin/query",
		`{"queries":[{"dataset":"users","measures":[{"agg":"count"}]}]}`, nil)
	data, _ := env["data"].(map[string]any)
	results, _ := data["results"].([]any)
	if st != 200 || env["success"] != true || len(results) != 1 {
		t.Fatalf("%d %v", st, env)
	}
	first, _ := results[0].(map[string]any)
	res, _ := first["data"].(map[string]any)
	rows, _ := res["rows"].([]any)
	if len(rows) != 1 || fmt.Sprint(rows[0]) != "[7]" {
		t.Fatalf("result %v", first)
	}
}

func TestAdminHandler_Query_InvalidSpec_ReturnsPerQueryError(t *testing.T) {
	st, env := adminCall(t, adminApp(adminFakeStore{}, nil), "POST", "/api/v1/admin/query",
		`{"queries":[{"dataset":"users","columns":["password_hash"]},{"dataset":"users"}]}`, nil)
	data, _ := env["data"].(map[string]any)
	results, _ := data["results"].([]any)
	if st != 200 || len(results) != 2 {
		t.Fatalf("%d %v", st, env)
	}
	bad, _ := results[0].(map[string]any)
	e, _ := bad["error"].(map[string]any)
	good, _ := results[1].(map[string]any)
	if e["code"] != "VALIDATION_ERROR" || good["data"] == nil {
		t.Fatalf("results %v", results)
	}
}

func TestAdminHandler_Query_BadBatchSize_400(t *testing.T) {
	app := adminApp(adminFakeStore{}, nil)
	many := strings.TrimSuffix(strings.Repeat(`{"dataset":"users"},`, 26), ",")
	for name, body := range map[string]string{"Empty": `{"queries":[]}`, "26Queries": `{"queries":[` + many + `]}`, "NotJSON": `{`} {
		if st, env := adminCall(t, app, "POST", "/api/v1/admin/query", body, nil); st != 400 || errCode(env) != "VALIDATION_ERROR" {
			t.Errorf("%s: %d %v", name, st, env)
		}
	}
}

func TestAdminHandler_Query_AuditHasNoFilterValues(t *testing.T) {
	capture := &captureAudit{}
	audit := usecase.NewAuditWriter(capture, 8)
	app := adminApp(adminFakeStore{}, audit)
	st, _ := adminCall(t, app, "POST", "/api/v1/admin/query",
		`{"queries":[{"dataset":"users","columns":["id"],"filters":[{"column":"email","op":"contains","values":["secret.person@example.com"]}]}]}`, nil)
	audit.Stop(context.Background())
	if st != 200 || len(capture.logs) != 1 {
		t.Fatalf("%d logs %v", st, capture.logs)
	}
	l := capture.logs[0]
	if l.Action != "ADMIN_QUERY" || l.AccountID == nil || strings.Contains(string(l.Metadata), "secret.person") ||
		!strings.Contains(string(l.Metadata), `"users"`) || !strings.Contains(string(l.Metadata), `"email"`) {
		t.Fatalf("audit %+v metadata %s", l, l.Metadata)
	}
}

func TestAdminHandler_Dashboards_CRUD(t *testing.T) {
	app := adminApp(adminFakeStore{}, nil)
	if st, env := adminCall(t, app, "GET", "/api/v1/admin/dashboards", "", nil); st != 200 || env["data"] == nil {
		t.Fatalf("list %d %v", st, env)
	}
	if st, env := adminCall(t, app, "POST", "/api/v1/admin/dashboards", `{"name":"Tổng quan","widgets":[]}`, nil); st != 201 {
		t.Fatalf("create %d %v", st, env)
	}
	if st, env := adminCall(t, app, "POST", "/api/v1/admin/dashboards", `{"name":"","widgets":[]}`, nil); st != 400 || errCode(env) != "VALIDATION_ERROR" {
		t.Fatalf("create empty name %d %v", st, env)
	}
	id := uuid.NewString()
	st, env := adminCall(t, app, "PUT", "/api/v1/admin/dashboards/"+id, `{"name":"x","widgets":[],"version":3}`, nil)
	data, _ := env["data"].(map[string]any)
	if st != 200 || data["version"] != float64(4) {
		t.Fatalf("update %d %v", st, env)
	}
	if st, env := adminCall(t, app, "PUT", "/api/v1/admin/dashboards/"+id, `{"name":"x","widgets":[]}`, nil); st != 400 {
		t.Fatalf("update without version %d %v", st, env)
	}
	if st, _ := adminCall(t, app, "PUT", "/api/v1/admin/dashboards/not-a-uuid", `{"name":"x","version":1}`, nil); st != 400 {
		t.Fatalf("bad id %d", st)
	}
	if st, _ := adminCall(t, app, "DELETE", "/api/v1/admin/dashboards/"+id, "", nil); st != 200 {
		t.Fatalf("delete %d", st)
	}
}

func TestAdminHandler_UpdateDashboard_Conflict_409(t *testing.T) {
	app := adminApp(adminFakeStore{updateErr: fmt.Errorf("x: %w", repository.ErrDashboardConflict)}, nil)
	st, env := adminCall(t, app, "PUT", "/api/v1/admin/dashboards/"+uuid.NewString(), `{"name":"x","widgets":[],"version":1}`, nil)
	if st != 409 || errCode(env) != "DASHBOARD_CONFLICT" {
		t.Fatalf("%d %v", st, env)
	}
}

func TestAdminHandler_Dashboard_NotFound_404(t *testing.T) {
	missing := fmt.Errorf("x: %w", repository.ErrNotFound)
	app := adminApp(adminFakeStore{updateErr: missing, deleteErr: missing}, nil)
	if st, env := adminCall(t, app, "PUT", "/api/v1/admin/dashboards/"+uuid.NewString(), `{"name":"x","version":1}`, nil); st != 404 || errCode(env) != "NOT_FOUND" {
		t.Fatalf("update %d %v", st, env)
	}
	if st, env := adminCall(t, app, "DELETE", "/api/v1/admin/dashboards/"+uuid.NewString(), "", nil); st != 404 || errCode(env) != "NOT_FOUND" {
		t.Fatalf("delete %d %v", st, env)
	}
}
