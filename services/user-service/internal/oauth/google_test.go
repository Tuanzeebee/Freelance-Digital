package oauth

import (
	"context"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

func TestGeneratePKCE_ShapeAndChallenge(t *testing.T) {
	state, verifier, challenge, err := GeneratePKCE()
	if err != nil {
		t.Fatalf("pkce: %v", err)
	}
	if len(state) != 43 || len(verifier) != 43 { // 32B base64url
		t.Fatalf("want 43-char state/verifier; got %d/%d", len(state), len(verifier))
	}
	sum := sha256.Sum256([]byte(verifier))
	if challenge != base64.RawURLEncoding.EncodeToString(sum[:]) {
		t.Fatal("challenge must be S256(verifier)")
	}
	_, verifier2, _, _ := GeneratePKCE()
	if verifier == verifier2 {
		t.Fatal("verifiers must be random")
	}
}

func TestAuthURL_CarriesPKCEAndState(t *testing.T) {
	g := NewGoogleProvider("client-123", "secret", "http://localhost/cb")
	u := g.AuthURL("mystate", "mychallenge")
	for _, want := range []string{
		"accounts.google.com/o/oauth2/v2/auth",
		"client_id=client-123",
		"state=mystate",
		"code_challenge=mychallenge",
		"code_challenge_method=S256",
		"scope=openid+email+profile",
	} {
		if !strings.Contains(u, want) {
			t.Fatalf("auth url missing %q: %s", want, u)
		}
	}
}

func TestConfigured(t *testing.T) {
	if NewGoogleProvider("", "", "cb").Configured() {
		t.Fatal("empty creds must be unconfigured")
	}
	if !NewGoogleProvider("id", "secret", "cb").Configured() {
		t.Fatal("full creds must be configured")
	}
}

// signGoogleIDToken fabricates an id_token with the given claims. The
// provider does not verify the signature (TLS channel trust), so any RSA key
// works — claims validation is what's under test.
func signGoogleIDToken(t *testing.T, claims jwt.MapClaims) string {
	t.Helper()
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatalf("key: %v", err)
	}
	raw, err := jwt.NewWithClaims(jwt.SigningMethodRS256, claims).SignedString(key)
	if err != nil {
		t.Fatalf("sign: %v", err)
	}
	return raw
}

func TestParseIDToken_ValidClaims(t *testing.T) {
	g := NewGoogleProvider("client-123", "secret", "cb")
	raw := signGoogleIDToken(t, jwt.MapClaims{
		"iss": "https://accounts.google.com", "aud": "client-123", "sub": "sub-1",
		"exp":   time.Now().Add(time.Hour).Unix(),
		"email": "Alice@Gmail.com", "email_verified": true, "name": "Alice",
	})
	id, err := g.parseIDToken(raw)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	if id.Sub != "sub-1" || id.Email != "alice@gmail.com" || !id.EmailVerified {
		t.Fatalf("bad identity: %+v", id)
	}
}

func TestParseIDToken_EmailVerifiedAsString(t *testing.T) {
	g := NewGoogleProvider("client-123", "secret", "cb")
	raw := signGoogleIDToken(t, jwt.MapClaims{
		"iss": "accounts.google.com", "aud": "client-123", "sub": "s",
		"exp": time.Now().Add(time.Hour).Unix(), "email": "a@b.c", "email_verified": "true",
	})
	id, err := g.parseIDToken(raw)
	if err != nil || !id.EmailVerified {
		t.Fatalf("string 'true' must count as verified: %+v err=%v", id, err)
	}
}

func TestExchange_AgainstMockTokenEndpoint(t *testing.T) {
	idToken := signGoogleIDToken(t, jwt.MapClaims{
		"iss": "https://accounts.google.com", "aud": "client-123", "sub": "sub-42",
		"exp":   time.Now().Add(time.Hour).Unix(),
		"email": "bob@gmail.com", "email_verified": true,
	})
	var gotForm url.Values
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_ = r.ParseForm()
		gotForm = r.PostForm
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]string{"id_token": idToken})
	}))
	defer srv.Close()

	g := NewGoogleProvider("client-123", "secret", "http://localhost/cb")
	g.TokenEndpoint = srv.URL

	id, err := g.Exchange(context.Background(), "the-code", "the-verifier")
	if err != nil {
		t.Fatalf("exchange: %v", err)
	}
	if id.Sub != "sub-42" || id.Email != "bob@gmail.com" || !id.EmailVerified {
		t.Fatalf("bad identity: %+v", id)
	}
	// PKCE verifier and grant params must reach the token endpoint.
	if gotForm.Get("code_verifier") != "the-verifier" || gotForm.Get("code") != "the-code" ||
		gotForm.Get("grant_type") != "authorization_code" {
		t.Fatalf("bad token request form: %v", gotForm)
	}
}

func TestExchange_TokenEndpointErrors(t *testing.T) {
	deny := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		http.Error(w, `{"error":"invalid_grant"}`, http.StatusBadRequest)
	}))
	defer deny.Close()
	g := NewGoogleProvider("client-123", "secret", "cb")
	g.TokenEndpoint = deny.URL
	if _, err := g.Exchange(context.Background(), "bad", "v"); err == nil {
		t.Fatal("non-200 token response must fail")
	}

	empty := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{}`))
	}))
	defer empty.Close()
	g.TokenEndpoint = empty.URL
	if _, err := g.Exchange(context.Background(), "c", "v"); err == nil {
		t.Fatal("missing id_token must fail")
	}
}

func TestParseIDToken_RejectsBadClaims(t *testing.T) {
	g := NewGoogleProvider("client-123", "secret", "cb")
	future := time.Now().Add(time.Hour).Unix()
	cases := map[string]jwt.MapClaims{
		"wrong issuer":   {"iss": "https://evil.example", "aud": "client-123", "sub": "s", "exp": future},
		"wrong audience": {"iss": "https://accounts.google.com", "aud": "other-client", "sub": "s", "exp": future},
		"expired":        {"iss": "https://accounts.google.com", "aud": "client-123", "sub": "s", "exp": time.Now().Add(-time.Hour).Unix()},
		"missing sub":    {"iss": "https://accounts.google.com", "aud": "client-123", "exp": future},
	}
	for name, claims := range cases {
		if _, err := g.parseIDToken(signGoogleIDToken(t, claims)); err == nil {
			t.Fatalf("%s: must be rejected", name)
		}
	}
}
