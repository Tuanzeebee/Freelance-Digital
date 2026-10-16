package handler

import (
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/x509"
	"encoding/json"
	"encoding/pem"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gofiber/fiber/v2"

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
	t.Helper()
	req := httptest.NewRequest(http.MethodPost, "/api/v1/auth/privy/exchange", strings.NewReader(body))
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
