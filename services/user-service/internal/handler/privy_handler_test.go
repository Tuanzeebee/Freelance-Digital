package handler

import (
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/x509"
	"encoding/json"
	"encoding/pem"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/privy"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/usecase"
)

func privyApp(t *testing.T, v *privy.Verifier) *fiber.App {
	t.Helper()
	app := fiber.New()
	uc := usecase.NewAuthUsecase(usecase.AuthDeps{Privy: v})
	next := func(c *fiber.Ctx) error { return c.Next() }
	NewAuthHandler(uc, nil, "").Register(app.Group("/api/v1"), next, func(RouteLimit) fiber.Handler { return next })
	return app
}

func testVerifier(t *testing.T) *privy.Verifier {
	t.Helper()
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	der, err := x509.MarshalPKIXPublicKey(&key.PublicKey)
	if err != nil {
		t.Fatal(err)
	}
	v, err := privy.NewVerifier("app-test", string(pem.EncodeToMemory(&pem.Block{Type: "PUBLIC KEY", Bytes: der})))
	if err != nil {
		t.Fatal(err)
	}
	return v
}

func postExchange(t *testing.T, app *fiber.App, body string) (int, string) {
	return postJSON(t, app, "/api/v1/auth/privy/exchange", body)
}

func postJSON(t *testing.T, app *fiber.App, path, body string) (int, string) {
	t.Helper()
	req := httptest.NewRequest(http.MethodPost, path, strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	resp, err := app.Test(req)
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	var env Envelope
	if err := json.NewDecoder(resp.Body).Decode(&env); err != nil {
		t.Fatal(err)
	}
	code := ""
	if env.Error != nil {
		code = env.Error.Code
	}
	return resp.StatusCode, code
}

const bothTokens = `{"access_token":"x","identity_token":"y"}`

func TestPrivyExchange_NotConfigured_Returns503(t *testing.T) {
	status, code := postExchange(t, privyApp(t, nil), bothTokens)
	if status != 503 || code != "PRIVY_NOT_CONFIGURED" {
		t.Fatalf("got %d %q", status, code)
	}
}

func TestPrivyExchange_GarbageToken_Returns401(t *testing.T) {
	status, code := postExchange(t, privyApp(t, testVerifier(t)), bothTokens)
	if status != 401 || code != "TOKEN_INVALID" {
		t.Fatalf("got %d %q", status, code)
	}
}

func TestPrivyExchange_MissingField_Returns400(t *testing.T) {
	status, code := postExchange(t, privyApp(t, nil), `{"access_token":"x"}`)
	if status != 400 || code != "VALIDATION_ERROR" {
		t.Fatalf("got %d %q", status, code)
	}
}

// Regression: parseBody used to write the 400 and then let the handler carry on
// into the usecase (e.g. register created accounts with an invalid email).
func TestParseBody_InvalidBodies_Return400(t *testing.T) {
	tests := []struct {
		name, path, body, wantCode string
	}{
		{"register bad email", "/api/v1/auth/register", `{"email":"not-an-email","password":"correct horse battery"}`, "VALIDATION_ERROR"},
		{"email start bad email", "/api/v1/auth/email/start", `{"email":"nope"}`, "VALIDATION_ERROR"},
		{"email verify short otp", "/api/v1/auth/email/verify", `{"email":"a@b.co","otp":"123"}`, "VALIDATION_ERROR"},
		{"wallet nonce bad address", "/api/v1/auth/wallet/nonce", `{"address":"0x123","chainId":43113}`, "VALIDATION_ERROR"},
		{"privy exchange missing identity_token", "/api/v1/auth/privy/exchange", `{"access_token":"x"}`, "VALIDATION_ERROR"},
		{"malformed json", "/api/v1/auth/email/start", `{"email":`, "INVALID_BODY"},
	}
	app := privyApp(t, nil)
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			status, code := postJSON(t, app, tc.path, tc.body)
			if status != 400 || code != tc.wantCode {
				t.Fatalf("got %d %q, want 400 %q", status, code, tc.wantCode)
			}
		})
	}
}

// countLimiter allows `limit` hits per key; window is ignored.
type countLimiter map[string]int

func (l countLimiter) Allow(_ context.Context, key string, limit int, _ time.Duration) (bool, time.Duration, error) {
	l[key]++
	return l[key] <= limit, 0, nil
}

// M8: /auth/privy/sync can mail, so it is limited like exchange (30 / 15 min),
// keyed per account.
func TestPrivySync_RateLimitedPerAccount(t *testing.T) {
	app := fiber.New()
	uc := usecase.NewAuthUsecase(usecase.AuthDeps{Privy: testVerifier(t)})
	// Stands in for the JWT middleware: the account comes from a test header.
	requireAuth := func(c *fiber.Ctx) error {
		c.Locals("rbac.account_id", uuid.MustParse(c.Get("X-Test-Account")))
		return c.Next()
	}
	next := func(c *fiber.Ctx) error { return c.Next() }
	NewAuthHandler(uc, countLimiter{}, "").Register(app.Group("/api/v1"), requireAuth, func(RouteLimit) fiber.Handler { return next })

	sync := func(account string) int {
		req := httptest.NewRequest(http.MethodPost, "/api/v1/auth/privy/sync", strings.NewReader(`{"identity_token":"x"}`))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("X-Test-Account", account)
		resp, err := app.Test(req)
		if err != nil {
			t.Fatal(err)
		}
		resp.Body.Close()
		return resp.StatusCode
	}
	a, b := uuid.NewString(), uuid.NewString()
	for i := 0; i < 30; i++ {
		if got := sync(a); got != http.StatusUnauthorized { // garbage token, past the limiter
			t.Fatalf("request %d: got %d", i+1, got)
		}
	}
	if got := sync(a); got != http.StatusTooManyRequests {
		t.Fatalf("31st request: got %d, want 429", got)
	}
	if got := sync(b); got != http.StatusUnauthorized {
		t.Fatalf("another account shares the budget: got %d", got)
	}
}

func TestMapAuthError_EmbeddedWalletUsePrivy_Returns403(t *testing.T) {
	app := fiber.New()
	app.Post("/x", func(c *fiber.Ctx) error {
		return mapAuthError(c, fmt.Errorf("AuthUsecase.WalletVerify: %w", usecase.ErrEmbeddedWalletUsePrivy))
	})
	status, code := postJSON(t, app, "/x", "{}")
	if status != 403 || code != "EMBEDDED_WALLET_USE_PRIVY" {
		t.Fatalf("got %d %q", status, code)
	}
}
