package proxy

import "testing"

// ADR-036: admin queries go to user-service behind a token, 120 calls a minute per account.
func TestProxy_AdminQuery_RequiresAuthAndLimited(t *testing.T) {
	app := dot1App(t)
	if status, _ := call(t, app, "POST", "/api/v1/admin/query", ""); status != 401 {
		t.Fatalf("no token: %d, want 401", status)
	}
	for i := range 120 {
		if status, body := call(t, app, "POST", "/api/v1/admin/query", "Bearer a"); status != 200 || body != "user" {
			t.Fatalf("call %d: %d %s", i+1, status, body)
		}
	}
	if status, _ := call(t, app, "POST", "/api/v1/admin/query", "Bearer a"); status != 429 {
		t.Fatalf("call 121: %d, want 429", status)
	}
	if status, _ := call(t, app, "POST", "/api/v1/admin/query", "Bearer b"); status != 200 {
		t.Fatalf("another account: %d, want 200", status)
	}
	if status, body := call(t, app, "GET", "/api/v1/admin/datasets", "Bearer a"); status != 200 || body != "user" {
		t.Fatalf("datasets: %d %s", status, body)
	}
}
