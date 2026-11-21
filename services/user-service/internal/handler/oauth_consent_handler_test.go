package handler

import (
	"bytes"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/middleware"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/oauthsrv"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/token"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/usecase"
)

// An MCP access token is signed with the same key as web tokens but carries aud prova-mcp;
// the web middleware must refuse it on every consent and connected-apps route.
func TestConsentHandler_MCPToken_401(t *testing.T) {
	tokens, _, err := token.NewService(token.Config{})
	if err != nil {
		t.Fatal(err)
	}
	key, kid := tokens.SigningKey()
	claims := jwt.MapClaims{"iss": "https://provaspace.app", "aud": []string{"prova-mcp"}, "sub": uuid.NewString(),
		"account_id": uuid.NewString(), "scope": "search credits ai.generate drafts.create",
		"exp": time.Now().Add(time.Minute).Unix(), "iat": time.Now().Unix()}
	tok := jwt.NewWithClaims(jwt.SigningMethodRS256, claims)
	tok.Header["kid"] = kid
	mcp, err := tok.SignedString(key)
	if err != nil {
		t.Fatal(err)
	}
	app := fiber.New()
	h := NewOAuthConsentHandler(&usecase.OAuthConsentUsecase{}, &oauthsrv.Registrar{})
	noLimit := func(RouteLimit) fiber.Handler { return func(c *fiber.Ctx) error { return c.Next() } }
	h.Register(app, app.Group("/api/v1"), middleware.JWT(tokens, nil), noLimit)
	for _, r := range []struct{ method, path string }{
		{"GET", "/api/v1/oauth/consent/" + uuid.NewString()},
		{"POST", "/api/v1/oauth/consent/" + uuid.NewString()},
		{"GET", "/api/v1/me/connected-apps"},
		{"DELETE", "/api/v1/me/connected-apps/" + uuid.NewString()},
	} {
		req := httptest.NewRequest(r.method, r.path, bytes.NewBufferString(`{"decision":"approve","scopes":["search"]}`))
		req.Header.Set("Authorization", "Bearer "+mcp)
		req.Header.Set("Content-Type", "application/json")
		resp, err := app.Test(req)
		if err != nil {
			t.Fatal(err)
		}
		if resp.StatusCode != http.StatusUnauthorized {
			t.Errorf("%s %s = %d, want 401", r.method, r.path, resp.StatusCode)
		}
	}
}

func TestRegisterHandler_InvalidRedirect_RFC7591Error(t *testing.T) {
	app := fiber.New()
	h := NewOAuthConsentHandler(&usecase.OAuthConsentUsecase{}, &oauthsrv.Registrar{Now: time.Now})
	noLimit := func(RouteLimit) fiber.Handler { return func(c *fiber.Ctx) error { return c.Next() } }
	h.Register(app, app.Group("/api/v1"), func(c *fiber.Ctx) error { return c.Next() }, noLimit)
	req := httptest.NewRequest("POST", "/oauth/register", bytes.NewBufferString(`{"client_name":"X","redirect_uris":["evil://cb"]}`))
	req.Header.Set("Content-Type", "application/json")
	resp, err := app.Test(req)
	if err != nil {
		t.Fatal(err)
	}
	body, _ := io.ReadAll(resp.Body)
	var out map[string]string
	_ = json.Unmarshal(body, &out)
	if resp.StatusCode != 400 || out["error"] != "invalid_redirect_uri" {
		t.Fatalf("%d %s", resp.StatusCode, body)
	}
}

// The 11th registration from one IP within an hour is refused by the route limit.
func TestRegister_RateLimit_11thInHour_429(t *testing.T) {
	app := fiber.New()
	h := NewOAuthConsentHandler(&usecase.OAuthConsentUsecase{}, &oauthsrv.Registrar{Now: time.Now})
	lim := countLimiter{}
	rl := func(l RouteLimit) fiber.Handler { return middleware.RateLimit(lim, l.Scope, l.Limit, l.Window) }
	h.Register(app, app.Group("/api/v1"), func(c *fiber.Ctx) error { return c.Next() }, rl)
	codes := []int{}
	for range 11 {
		req := httptest.NewRequest("POST", "/oauth/register", bytes.NewBufferString(`{}`))
		req.Header.Set("Content-Type", "application/json")
		resp, err := app.Test(req)
		if err != nil {
			t.Fatal(err)
		}
		codes = append(codes, resp.StatusCode)
	}
	if codes[9] == http.StatusTooManyRequests || codes[10] != http.StatusTooManyRequests {
		t.Fatalf("codes %v", codes)
	}
}
