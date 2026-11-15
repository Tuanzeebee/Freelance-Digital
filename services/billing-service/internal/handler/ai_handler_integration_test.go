package handler

import (
	"strings"
	"testing"

	"github.com/google/uuid"
)

func detail(env map[string]any, k string) any {
	e, _ := env["error"].(map[string]any)
	d, _ := e["details"].(map[string]any)
	return d[k]
}

func TestAIQuote_CostAndBalance(t *testing.T) {
	app, _ := newTestApp(t, nil)
	h := signed(uuid.NewString())
	st, env := call(t, app, "/api/v1/billing/ai/quote?action=job_brief_optimize&chars=1200", h)
	if st != 200 || data(env)["cost"] != float64(15) || data(env)["balance"] != float64(50) {
		t.Fatalf("status %d env %v", st, env)
	}
	if st, env := call(t, app, "/api/v1/billing/ai/quote?action=job_brief_optimize&chars=abc", h); st != 400 {
		t.Fatalf("bad chars %d %v", st, env)
	}
	if st, env := call(t, app, "/api/v1/billing/ai/quote?action=nope&chars=10", h); st != 400 || errCode(env) != "ACTION_UNAVAILABLE" {
		t.Fatalf("unknown action %d %v", st, env)
	}
}

func TestAIGenerate_202ThenPollPending(t *testing.T) {
	app, _ := newTestApp(t, nil)
	acct := uuid.NewString()
	st, env := send(t, app, "POST", "/api/v1/billing/ai/generations",
		`{"action":"job_brief_optimize","input":"Cần thiết kế logo","expected_cost":10}`, withKey(signed(acct), uuid.NewString()))
	if st != 202 || data(env)["status"] != "pending" {
		t.Fatalf("status %d env %v", st, env)
	}
	id := data(env)["generation_id"].(string)
	if st, env := call(t, app, "/api/v1/billing/ai/generations/"+id, signed(acct)); st != 200 || data(env)["status"] != "pending" {
		t.Fatalf("poll %d %v", st, env)
	}
	if st, _ := call(t, app, "/api/v1/billing/ai/generations/"+id, signed(uuid.NewString())); st != 404 {
		t.Fatalf("other account %d", st)
	}
}

func TestAIGenerate_CostChanged_409WithCost(t *testing.T) {
	app, _ := newTestApp(t, nil)
	body := `{"action":"job_brief_optimize","input":"` + strings.Repeat("a", 1500) + `","expected_cost":10}`
	st, env := send(t, app, "POST", "/api/v1/billing/ai/generations", body, withKey(signed(uuid.NewString()), uuid.NewString()))
	if st != 409 || errCode(env) != "COST_CHANGED" || detail(env, "cost") != float64(15) {
		t.Fatalf("status %d env %v", st, env)
	}
}

func TestAIGenerate_NotEnough_402(t *testing.T) {
	app, _ := newTestApp(t, nil)
	acct := uuid.NewString()
	body := `{"action":"job_brief_optimize","input":"brief","expected_cost":10}`
	for i := 0; i < 5; i++ {
		if st, _ := send(t, app, "POST", "/api/v1/billing/ai/generations", body, withKey(signed(acct), uuid.NewString())); st != 202 {
			t.Fatalf("generation %d status %d", i, st)
		}
	}
	st, env := send(t, app, "POST", "/api/v1/billing/ai/generations", body, withKey(signed(acct), uuid.NewString()))
	if st != 402 || errCode(env) != "INSUFFICIENT_CREDITS" || detail(env, "balance") != float64(0) {
		t.Fatalf("status %d env %v", st, env)
	}
}

func TestAIGenerate_NoKey_400(t *testing.T) {
	app, _ := newTestApp(t, nil)
	if st, _ := send(t, app, "POST", "/api/v1/billing/ai/generations",
		`{"action":"job_brief_optimize","input":"brief","expected_cost":10}`, signed(uuid.NewString())); st != 400 {
		t.Fatalf("status %d", st)
	}
}
