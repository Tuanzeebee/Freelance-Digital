package handler

import (
	"strings"
	"testing"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/config"
	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/usecase"
)

// devPaths lists every /dev/* route a development app registers, so routes
// added later (/dev/faults, /dev/clock: ADR-038) are covered automatically.
func devPaths(t *testing.T) map[string]string {
	t.Helper()
	out := map[string]string{}
	for _, r := range newApp(true, nil).GetRoutes(true) {
		if strings.HasPrefix(r.Path, "/api/v1/dev/") && r.Method != "HEAD" {
			out[r.Method+" "+r.Path] = r.Method
		}
	}
	if len(out) == 0 {
		t.Fatal("a development app registers no /dev/* route: the test would prove nothing")
	}
	return out
}

// ADR-038 D4 / 01_DESIGN §4.2: outside development/test every /dev/* route is 404.
func TestDevRoutes_ProductionStagingOrUnknownEnv_NotFound(t *testing.T) {
	paths := devPaths(t)
	for _, env := range []string{"production", "staging", "", "prod", "dev", "Development", "test2"} {
		cfg := &config.Config{AppEnv: env}
		if cfg.DevRoutes() {
			t.Fatalf("APP_ENV=%q enables dev routes", env)
		}
		app := newApp(cfg.DevRoutes(), nil)
		for key, method := range paths {
			path := strings.TrimPrefix(key, method+" ")
			if code, _ := do(t, app, method, path, `{}`, nil); code != 404 {
				t.Fatalf("APP_ENV=%q: %s = %d, want 404", env, key, code)
			}
		}
	}
	for _, env := range []string{"development", "test"} {
		if !(&config.Config{AppEnv: env}).DevRoutes() {
			t.Fatalf("APP_ENV=%q must enable dev routes", env)
		}
	}
	for _, r := range []string{"POST /api/v1/dev/faults", "POST /api/v1/dev/clock", "GET /api/v1/dev/clock"} {
		if _, ok := paths[r]; !ok {
			t.Fatalf("%s is not among the dev routes checked above", r)
		}
	}
}

// Identity, the admin role and the input are checked before any DB access.
func TestDevFaults_NotAdminOrBadInput_Refused(t *testing.T) {
	app := fiber.New()
	(&Handler{Dev: usecase.NewDevUsecase(nil), DevRoute: true}).Register(app, goauth.InternalAuth("hmac"))
	const path = "/api/v1/dev/faults"
	ok := `{"kind":"payout","mode":"error_5xx","count":1}`
	if code, _ := do(t, app, "POST", path, ok, nil); code != 401 {
		t.Fatalf("unsigned: %d", code)
	}
	if code, env := do(t, app, "POST", path, ok, signed(uuid.NewString(), "CLIENT", "")); code != 403 || errCode(env) != "FORBIDDEN" {
		t.Fatalf("not admin: %d %v", code, env)
	}
	admin := signed(uuid.NewString(), "ADMIN", "")
	for _, body := range []string{
		`not json`,
		`{"kind":"hold","mode":"ok","count":1}`,
		`{"kind":"payout","mode":"latency:5","count":1}`,
		`{"kind":"payout","mode":"ok","count":-1}`,
		`{"kind":"payout","mode":"ok","count":101}`,
		`{"kind":"refund","mode":"latency","count":1}`,
		`{"kind":"refund","mode":"latency","count":1,"latency_ms":10001}`,
	} {
		if code, env := do(t, app, "POST", path, body, admin); code != 400 || errCode(env) != "VALIDATION_ERROR" {
			t.Fatalf("%s: %d %v", body, code, env)
		}
	}
}
