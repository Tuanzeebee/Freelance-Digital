package middleware

import (
	"crypto/rand"
	"crypto/rsa"
	"encoding/base64"
	"encoding/json"
	"io"
	"math/big"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"
)

const testIssuer = "https://provaspace.app"
const meta = "https://provaspace.app/.well-known/oauth-protected-resource/mcp"

type keys struct {
	priv *rsa.PrivateKey
	jwks *httptest.Server
}

func newKeys(t *testing.T) *keys {
	t.Helper()
	priv, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	doc, _ := json.Marshal(map[string]any{"keys": []map[string]string{{
		"kty": "RSA", "kid": "k1", "use": "sig", "alg": "RS256",
		"n": base64.RawURLEncoding.EncodeToString(priv.N.Bytes()),
		"e": base64.RawURLEncoding.EncodeToString(big.NewInt(int64(priv.E)).Bytes()),
	}}})
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { _, _ = w.Write(doc) }))
	t.Cleanup(srv.Close)
	return &keys{priv: priv, jwks: srv}
}

func (k *keys) sign(t *testing.T, iss string, aud []string, scope string) string {
	t.Helper()
	tok := jwt.NewWithClaims(jwt.SigningMethodRS256, jwt.MapClaims{"iss": iss, "aud": aud, "sub": "x",
		"account_id": uuid.NewString(), "username": "u", "client_id": "dcr_1", "scope": scope,
		"exp": time.Now().Add(time.Minute).Unix(), "iat": time.Now().Unix()})
	tok.Header["kid"] = "k1"
	s, err := tok.SignedString(k.priv)
	if err != nil {
		t.Fatal(err)
	}
	return s
}

func (k *keys) guard() *MCPGuard {
	v := goauth.NewVerifier(goauth.Config{JWKSURL: k.jwks.URL, Issuer: testIssuer, Audience: MCPAudience})
	return newMCPGuard(func(c *fiber.Ctx, raw string) (*goauth.AccessClaims, error) { return v.Verify(c.Context(), raw) },
		goauth.NewHeaderSigner("s"), meta)
}

func call(t *testing.T, h fiber.Handler, token string) *http.Response {
	t.Helper()
	app := fiber.New()
	app.Get("/", h, func(c *fiber.Ctx) error {
		return c.SendString(c.Get(goauth.HeaderUserID) + "|" + c.Get(goauth.HeaderUserClient))
	})
	req := httptest.NewRequest("GET", "/", nil)
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	resp, err := app.Test(req)
	if err != nil {
		t.Fatal(err)
	}
	return resp
}

func TestMCPAuth_NoToken_401WithResourceMetadata(t *testing.T) {
	k := newKeys(t)
	resp := call(t, k.guard().Require("search"), "")
	if resp.StatusCode != 401 || resp.Header.Get("WWW-Authenticate") != `Bearer resource_metadata="`+meta+`"` {
		t.Fatalf("%d %q", resp.StatusCode, resp.Header.Get("WWW-Authenticate"))
	}
}

func TestMCPAuth_ValidToken_ForwardsSignedIdentityWithClient(t *testing.T) {
	k := newKeys(t)
	resp := call(t, k.guard().Require("search"), k.sign(t, testIssuer, []string{MCPAudience}, "search credits"))
	b, _ := io.ReadAll(resp.Body)
	if resp.StatusCode != 200 || !strings.HasSuffix(string(b), "|dcr_1") {
		t.Fatalf("%d %s", resp.StatusCode, b)
	}
}

func TestMCPAuth_WebToken_401(t *testing.T) {
	k := newKeys(t)
	web := k.sign(t, "freelance-digital/user-service", []string{"fdasmart-api"}, "")
	if resp := call(t, k.guard().Require("search"), web); resp.StatusCode != 401 {
		t.Fatalf("%d", resp.StatusCode)
	}
}

func TestMCPAuth_MissingScope_403InsufficientScope(t *testing.T) {
	k := newKeys(t)
	resp := call(t, k.guard().Require("drafts.create"), k.sign(t, testIssuer, []string{MCPAudience}, "search credits"))
	wa := resp.Header.Get("WWW-Authenticate")
	if resp.StatusCode != 403 || !strings.Contains(wa, `error="insufficient_scope"`) || !strings.Contains(wa, `scope="drafts.create"`) {
		t.Fatalf("%d %q", resp.StatusCode, wa)
	}
	// A scope that only starts the same way is not the scope.
	if resp := call(t, k.guard().Require("ai.generate"), k.sign(t, testIssuer, []string{MCPAudience}, "ai.generate.extra")); resp.StatusCode != 403 {
		t.Fatalf("prefix scope accepted: %d", resp.StatusCode)
	}
}

func TestMCPAuth_AlgNone_401(t *testing.T) {
	k := newKeys(t)
	header := base64.RawURLEncoding.EncodeToString([]byte(`{"alg":"none","typ":"JWT"}`))
	payload, _ := json.Marshal(map[string]any{"iss": testIssuer, "aud": []string{MCPAudience}, "account_id": uuid.NewString(),
		"scope": "search", "exp": time.Now().Add(time.Minute).Unix()})
	tok := header + "." + base64.RawURLEncoding.EncodeToString(payload) + "."
	if resp := call(t, k.guard().Require("search"), tok); resp.StatusCode != 401 {
		t.Fatalf("%d", resp.StatusCode)
	}
}

func TestMCPAuth_WrongIssuer_401(t *testing.T) {
	k := newKeys(t)
	if resp := call(t, k.guard().Require("search"), k.sign(t, "https://evil.example", []string{MCPAudience}, "search")); resp.StatusCode != 401 {
		t.Fatalf("%d", resp.StatusCode)
	}
}

func TestWebOrMCP_WebTokenUsesWebVerifier(t *testing.T) {
	k := newKeys(t)
	webCalled := false
	web := func(c *fiber.Ctx) error { webCalled = true; return c.Next() }
	resp := call(t, k.guard().WebOr(web, "search"), k.sign(t, "freelance-digital/user-service", []string{"fdasmart-api"}, ""))
	if resp.StatusCode != 200 || !webCalled {
		t.Fatalf("%d web %v", resp.StatusCode, webCalled)
	}
	webCalled = false
	resp = call(t, k.guard().WebOr(web, "search"), "")
	if !webCalled {
		t.Fatal("guest did not reach the web handler")
	}
}

func TestWebOrMCP_ForgedAudInPayload_SignatureStillChecked(t *testing.T) {
	k := newKeys(t)
	other, _ := rsa.GenerateKey(rand.Reader, 2048)
	tok := jwt.NewWithClaims(jwt.SigningMethodRS256, jwt.MapClaims{"iss": testIssuer, "aud": []string{MCPAudience},
		"account_id": uuid.NewString(), "scope": "search", "exp": time.Now().Add(time.Minute).Unix()})
	tok.Header["kid"] = "k1"
	forged, _ := tok.SignedString(other)
	web := func(c *fiber.Ctx) error { return c.Next() }
	if resp := call(t, k.guard().WebOr(web, "search"), forged); resp.StatusCode != 401 {
		t.Fatalf("forged token passed: %d", resp.StatusCode)
	}
}

func TestAudIncludes_StringAndArray(t *testing.T) {
	mk := func(aud any) string {
		p, _ := json.Marshal(map[string]any{"aud": aud})
		return "h." + base64.RawURLEncoding.EncodeToString(p) + ".s"
	}
	if !audIncludes(mk("prova-mcp"), MCPAudience) || !audIncludes(mk([]string{"x", "prova-mcp"}), MCPAudience) ||
		audIncludes(mk("fdasmart-api"), MCPAudience) || audIncludes("garbage", MCPAudience) {
		t.Fatal("audIncludes")
	}
}
