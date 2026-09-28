package goauth

import (
	"context"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"io"
	"math/big"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
)

type testKey struct {
	kid  string
	priv *rsa.PrivateKey
}

func newTestKey(t *testing.T) testKey {
	t.Helper()
	priv, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatalf("generate key: %v", err)
	}
	der, err := x509.MarshalPKIXPublicKey(&priv.PublicKey)
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	sum := sha256.Sum256(der)
	return testKey{kid: hex.EncodeToString(sum[:8]), priv: priv}
}

// jwksServer serves the given keys the same way user-service's
// /.well-known/jwks.json does, counting fetches.
func jwksServer(t *testing.T, fetches *atomic.Int32, keys ...testKey) *httptest.Server {
	t.Helper()
	return httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		fetches.Add(1)
		type jwk struct {
			Kty, Use, Alg, Kid, N, E string
		}
		out := struct {
			Keys []map[string]string `json:"keys"`
		}{}
		for _, k := range keys {
			out.Keys = append(out.Keys, map[string]string{
				"kty": "RSA", "use": "sig", "alg": "RS256", "kid": k.kid,
				"n": base64.RawURLEncoding.EncodeToString(k.priv.PublicKey.N.Bytes()),
				"e": base64.RawURLEncoding.EncodeToString(big.NewInt(int64(k.priv.PublicKey.E)).Bytes()),
			})
		}
		_ = jwk{} // silence unused-type vet in older toolchains
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(out)
	}))
}

func signToken(t *testing.T, k testKey, mutate func(*AccessClaims)) string {
	t.Helper()
	now := time.Now().UTC()
	claims := &AccessClaims{
		AccountID:    uuid.New(),
		Username:     "alice",
		Roles:        []string{"CLIENT"},
		Permissions:  []string{"ASSET_VIEW"},
		TokenVersion: 1,
		AMR:          []string{"pwd"},
		RegisteredClaims: jwt.RegisteredClaims{
			Subject:   "sub",
			Issuer:    "freelance-digital/user-service",
			Audience:  jwt.ClaimStrings{"fdasmart-api"},
			IssuedAt:  jwt.NewNumericDate(now),
			ExpiresAt: jwt.NewNumericDate(now.Add(15 * time.Minute)),
			ID:        uuid.NewString(),
		},
	}
	if mutate != nil {
		mutate(claims)
	}
	tok := jwt.NewWithClaims(jwt.SigningMethodRS256, claims)
	tok.Header["kid"] = k.kid
	signed, err := tok.SignedString(k.priv)
	if err != nil {
		t.Fatalf("sign: %v", err)
	}
	return signed
}

func TestVerify_ValidToken(t *testing.T) {
	key := newTestKey(t)
	var fetches atomic.Int32
	srv := jwksServer(t, &fetches, key)
	defer srv.Close()

	v := NewVerifier(Config{JWKSURL: srv.URL})
	claims, err := v.Verify(context.Background(), signToken(t, key, nil))
	if err != nil {
		t.Fatalf("verify: %v", err)
	}
	if claims.Username != "alice" || len(claims.Roles) != 1 || claims.TokenVersion != 1 {
		t.Fatalf("bad claims: %+v", claims)
	}
	if fetches.Load() != 1 {
		t.Fatalf("want exactly 1 lazy JWKS fetch, got %d", fetches.Load())
	}
	// Second verify must reuse the cache.
	if _, err := v.Verify(context.Background(), signToken(t, key, nil)); err != nil {
		t.Fatalf("verify cached: %v", err)
	}
	if fetches.Load() != 1 {
		t.Fatalf("cache miss: %d fetches", fetches.Load())
	}
}

func TestVerify_RejectsBadTokens(t *testing.T) {
	key := newTestKey(t)
	other := newTestKey(t)
	var fetches atomic.Int32
	srv := jwksServer(t, &fetches, key)
	defer srv.Close()

	v := NewVerifier(Config{JWKSURL: srv.URL})
	ctx := context.Background()

	cases := map[string]string{
		"expired": signToken(t, key, func(c *AccessClaims) {
			c.ExpiresAt = jwt.NewNumericDate(time.Now().Add(-time.Minute))
		}),
		"wrong issuer": signToken(t, key, func(c *AccessClaims) {
			c.Issuer = "evil"
		}),
		"wrong audience": signToken(t, key, func(c *AccessClaims) {
			c.Audience = jwt.ClaimStrings{"other-api"}
		}),
		"wrong key (kid not in jwks)": signToken(t, other, nil),
		"garbage":                     "not.a.jwt",
	}
	for name, raw := range cases {
		if _, err := v.Verify(ctx, raw); err == nil {
			t.Errorf("%s: must be rejected", name)
		}
	}
}

func TestVerify_RefreshesOnRotatedKid(t *testing.T) {
	oldKey := newTestKey(t)
	newKey := newTestKey(t)

	// The JWKS starts with only the old key; after "rotation" it serves the
	// new one — like user-service restarting with a fresh JWT_PRIVATE_KEY_PEM.
	var fetches atomic.Int32
	var served atomic.Pointer[testKey]
	served.Store(&oldKey)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		fetches.Add(1)
		k := *served.Load()
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{"keys": []map[string]string{{
			"kty": "RSA", "use": "sig", "alg": "RS256", "kid": k.kid,
			"n": base64.RawURLEncoding.EncodeToString(k.priv.PublicKey.N.Bytes()),
			"e": base64.RawURLEncoding.EncodeToString(big.NewInt(int64(k.priv.PublicKey.E)).Bytes()),
		}}})
	}))
	defer srv.Close()

	v := NewVerifier(Config{JWKSURL: srv.URL, RefreshInterval: time.Millisecond})
	if _, err := v.Verify(context.Background(), signToken(t, oldKey, nil)); err != nil {
		t.Fatalf("seed: %v", err)
	}
	served.Store(&newKey)
	time.Sleep(5 * time.Millisecond)
	if _, err := v.Verify(context.Background(), signToken(t, newKey, nil)); err != nil {
		t.Fatalf("rotated kid must verify after refresh: %v", err)
	}
	if fetches.Load() < 2 {
		t.Fatalf("expected a refetch on unknown kid, got %d fetches", fetches.Load())
	}
}

// Gateway Middleware signs amr; a service's InternalAuth accepts it only
// untampered and bound to the same account.
func TestAMR_GatewayToService_SignedAndBound(t *testing.T) {
	key := newTestKey(t)
	var fetches atomic.Int32
	srv := jwksServer(t, &fetches, key)
	defer srv.Close()
	signer := NewHeaderSigner(testSecret)

	var forwarded http.Header
	gw := fiber.New()
	gw.Get("/x", Middleware(NewVerifier(Config{JWKSURL: srv.URL}), MiddlewareOptions{ForwardHeaders: true, Signer: signer}),
		func(c *fiber.Ctx) error {
			forwarded = http.Header{}
			c.Request().Header.VisitAll(func(k, v []byte) { forwarded.Set(string(k), string(v)) })
			return nil
		})
	req := httptest.NewRequest("GET", "/x", nil)
	req.Header.Set("Authorization", "Bearer "+signToken(t, key, func(c *AccessClaims) { c.AMR = []string{"pwd", "otp"} }))
	if resp, err := gw.Test(req); err != nil || resp.StatusCode != 200 {
		t.Fatalf("gateway: %v %d", err, resp.StatusCode)
	}

	svc := fiber.New()
	svc.Get("/echo", InternalAuth(testSecret), func(c *fiber.Ctx) error {
		ident, _ := IdentityFromContext(c)
		return c.SendString(strings.Join(ident.AMR, ",") + "|" + strconv.FormatBool(ident.HasAMR("otp")))
	})
	call := func(mutate func(http.Header)) (int, string) {
		h := forwarded.Clone()
		if mutate != nil {
			mutate(h)
		}
		r := httptest.NewRequest("GET", "/echo", nil)
		r.Header = h
		resp, err := svc.Test(r)
		if err != nil {
			t.Fatal(err)
		}
		b, _ := io.ReadAll(resp.Body)
		return resp.StatusCode, string(b)
	}
	if st, body := call(nil); st != 200 || body != "pwd,otp|true" {
		t.Fatalf("signed amr: %d %q", st, body)
	}
	if st, _ := call(func(h http.Header) { h.Set(HeaderUserAMR, "pwd,otp,hwk") }); st != 401 {
		t.Fatalf("tampered amr: %d", st)
	}
	other := signer.SignAMR(uuid.NewString(), "pwd,otp", time.Now())
	if st, _ := call(func(h http.Header) { h.Set(HeaderUserAMRSignature, other) }); st != 401 {
		t.Fatalf("amr signed for another account: %d", st)
	}
	if st, body := call(func(h http.Header) { h.Del(HeaderUserAMR); h.Del(HeaderUserAMRSignature) }); st != 200 || body != "|false" {
		t.Fatalf("no amr: %d %q", st, body)
	}
}

func TestMiddleware_AllowsAndRejects(t *testing.T) {
	key := newTestKey(t)
	var fetches atomic.Int32
	srv := jwksServer(t, &fetches, key)
	defer srv.Close()

	v := NewVerifier(Config{JWKSURL: srv.URL})
	app := fiber.New()
	app.Get("/protected", Middleware(v, MiddlewareOptions{ForwardHeaders: true}), func(c *fiber.Ctx) error {
		claims, ok := ClaimsFromContext(c)
		if !ok {
			return c.SendStatus(500)
		}
		return c.JSON(fiber.Map{
			"username": claims.Username,
			"x_user":   string(c.Request().Header.Peek("X-User-ID")),
		})
	})

	req := httptest.NewRequest("GET", "/protected", nil)
	req.Header.Set("Authorization", "Bearer "+signToken(t, key, nil))
	resp, err := app.Test(req)
	if err != nil || resp.StatusCode != 200 {
		t.Fatalf("valid token: err=%v status=%d", err, resp.StatusCode)
	}
	body, _ := io.ReadAll(resp.Body)
	var got map[string]string
	_ = json.Unmarshal(body, &got)
	if got["username"] != "alice" || got["x_user"] == "" {
		t.Fatalf("locals/header not forwarded: %v", got)
	}

	for name, header := range map[string]string{
		"no token":  "",
		"not a jwt": "Bearer junk",
	} {
		req := httptest.NewRequest("GET", "/protected", nil)
		if header != "" {
			req.Header.Set("Authorization", header)
		}
		resp, err := app.Test(req)
		if err != nil || resp.StatusCode != 401 {
			t.Fatalf("%s: want 401, got %d (err=%v)", name, resp.StatusCode, err)
		}
	}
}
