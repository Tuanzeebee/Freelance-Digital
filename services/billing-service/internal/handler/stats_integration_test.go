package handler

import (
	"testing"

	"github.com/google/uuid"
)

func TestBillingStatsHandler_FromAfterTo_400Validation(t *testing.T) {
	app, _ := newTestApp(t, []string{"vietqr"})
	h := signed(uuid.NewString())
	for _, q := range []string{"?from=2026-11-02T00:00:00Z&to=2026-11-01T00:00:00Z", "?all=true&from=2026-01-01T00:00:00Z"} {
		if st, env := call(t, app, "/api/v1/billing/stats"+q, h); st != 400 || env["error"].(map[string]any)["code"] != "VALIDATION_ERROR" {
			t.Fatalf("%s: %d %v", q, st, env)
		}
	}
}

func TestBillingStatsHandler_NoToken_401_Valid_200(t *testing.T) {
	app, _ := newTestApp(t, []string{"vietqr"})
	if st, _ := call(t, app, "/api/v1/billing/stats", nil); st != 401 {
		t.Fatalf("no identity: %d", st)
	}
	st, env := call(t, app, "/api/v1/billing/stats?all=true", signed(uuid.NewString()))
	if d := data(env); st != 200 || d["plan_code"] != "free" || d["recent_total"] != float64(0) || d["as_of"] == nil {
		t.Fatalf("%d %v", st, env)
	}
}
