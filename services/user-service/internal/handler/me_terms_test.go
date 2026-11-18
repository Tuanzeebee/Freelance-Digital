package handler

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"encoding/json"

	"github.com/gofiber/fiber/v2"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
)

func putTerms(t *testing.T, app *fiber.App, account, version string) (int, map[string]any) {
	t.Helper()
	req := httptest.NewRequest(http.MethodPut, "/api/v1/me/terms", strings.NewReader(`{"version":"`+version+`"}`))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-Test-Account", account)
	resp, err := app.Test(req)
	if err != nil {
		t.Fatal(err)
	}
	var env map[string]any
	_ = json.NewDecoder(resp.Body).Decode(&env)
	return resp.StatusCode, env
}

func TestMeHandler_Terms_Current_ShownInMeAndKeepsFirstTime(t *testing.T) {
	app, id := newTourAccount(t)
	status, first := putTerms(t, app, id, entity.PlatformTermsVersion)
	if status != http.StatusOK {
		t.Fatalf("status %d %v", status, first)
	}
	_, again := putTerms(t, app, id, entity.PlatformTermsVersion)
	at := func(env map[string]any) any { return env["data"].(map[string]any)["terms_accepted_at"] }
	if at(first) != at(again) {
		t.Fatalf("first %v again %v", at(first), at(again))
	}
	_, me := callMe(t, app, http.MethodGet, "/api/v1/me", id)
	acct := me["data"].(map[string]any)["account"].(map[string]any)
	if acct["terms_accepted_version"] != entity.PlatformTermsVersion {
		t.Fatalf("account %v", acct)
	}
}

func TestMeHandler_Deletion_RightEmail_Returns202ThenRepeatKeepsDate(t *testing.T) {
	app, id := newTourAccount(t)
	var email string
	_, me := callMe(t, app, http.MethodGet, "/api/v1/me", id)
	email, _ = me["data"].(map[string]any)["account"].(map[string]any)["email"].(string)
	post := func(value string) (int, map[string]any) {
		req := httptest.NewRequest(http.MethodPost, "/api/v1/me/deletion", strings.NewReader(`{"email":"`+value+`"}`))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("X-Test-Account", id)
		resp, err := app.Test(req)
		if err != nil {
			t.Fatal(err)
		}
		var env map[string]any
		_ = json.NewDecoder(resp.Body).Decode(&env)
		return resp.StatusCode, env
	}
	if status, env := post("wrong@example.test"); status != http.StatusBadRequest || errorCode(env) != "DELETION_EMAIL_MISMATCH" {
		t.Fatalf("status %d %v", status, env)
	}
	if email == "" {
		email, _ = me["data"].(map[string]any)["account"].(map[string]any)["username"].(string)
	}
	status, first := post(email)
	if status != http.StatusAccepted {
		t.Fatalf("status %d %v", status, first)
	}
	_, again := post(email)
	if first["data"].(map[string]any)["purge_at"] != again["data"].(map[string]any)["purge_at"] {
		t.Fatalf("first %v again %v", first, again)
	}
}

func TestMeHandler_Terms_OldVersion_Returns400(t *testing.T) {
	app, id := newTourAccount(t)
	status, env := putTerms(t, app, id, "2020-01")
	if status != http.StatusBadRequest || errorCode(env) != "TERMS_VERSION_INVALID" {
		t.Fatalf("status %d %v", status, env)
	}
}
