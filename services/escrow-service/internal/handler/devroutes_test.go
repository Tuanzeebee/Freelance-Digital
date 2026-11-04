package handler

import (
	"strings"
	"testing"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/config"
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
}
