package token

import (
	"crypto/rand"
	"crypto/rsa"
	"crypto/x509"
	"encoding/json"
	"encoding/pem"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
)

func newTestService(t *testing.T, ttl time.Duration) *Service {
	t.Helper()
	svc, generated, err := NewService(Config{AccessTTL: ttl})
	if err != nil {
		t.Fatalf("NewService: %v", err)
	}
	if !generated {
		t.Fatal("expected ephemeral key generation with empty PEM")
	}
	return svc
}

func TestIssueAndParse_RoundTrip(t *testing.T) {
	svc := newTestService(t, time.Minute)
	id := uuid.New()
	raw, exp, err := svc.IssueAccessToken(IssueInput{
		AccountID:    id,
		Username:     "alice",
		Roles:        []string{"CLIENT"},
		Permissions:  []string{"ASSET_VIEW_ALL"},
		TokenVersion: 3,
		AMR:          []string{"pwd"},
	})
	if err != nil {
		t.Fatalf("issue: %v", err)
	}
	if time.Until(exp) <= 0 {
		t.Fatal("expiry must be in the future")
	}
	claims, err := svc.ParseAccessToken(raw)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	if claims.AccountID != id || claims.Username != "alice" {
		t.Fatalf("claims mismatch: %+v", claims)
	}
	if claims.TokenVersion != 3 {
		t.Fatalf("tv mismatch: %d", claims.TokenVersion)
	}
	if len(claims.AMR) != 1 || claims.AMR[0] != "pwd" {
		t.Fatalf("amr mismatch: %v", claims.AMR)
	}
	if claims.ID == "" {
		t.Fatal("jti must be set")
	}
}

func TestParse_ExpiredToken_Fails(t *testing.T) {
	// NewService clamps TTL <= 0 to the default, so use 1ns and let it lapse.
	svc := newTestService(t, time.Nanosecond)
	raw, _, err := svc.IssueAccessToken(IssueInput{AccountID: uuid.New()})
	if err != nil {
		t.Fatalf("issue: %v", err)
	}
	time.Sleep(10 * time.Millisecond)
	if _, err := svc.ParseAccessToken(raw); err == nil {
		t.Fatal("expected expired token to fail")
	}
}

func TestParse_WrongKey_Fails(t *testing.T) {
	signer := newTestService(t, time.Minute)
	verifier := newTestService(t, time.Minute)
	raw, _, err := signer.IssueAccessToken(IssueInput{AccountID: uuid.New()})
	if err != nil {
		t.Fatalf("issue: %v", err)
	}
	if _, err := verifier.ParseAccessToken(raw); err == nil {
		t.Fatal("expected unknown kid / bad signature to fail")
	}
	if err == nil {
		return
	}
}

func TestParse_UnknownKid_MentionsKid(t *testing.T) {
	signer := newTestService(t, time.Minute)
	verifier := newTestService(t, time.Minute)
	raw, _, _ := signer.IssueAccessToken(IssueInput{AccountID: uuid.New()})
	_, err := verifier.ParseAccessToken(raw)
	if err == nil || !strings.Contains(err.Error(), "kid") {
		t.Fatalf("expected kid error; got %v", err)
	}
}

func TestJWKS_ContainsSigningKid(t *testing.T) {
	svc := newTestService(t, time.Minute)
	doc, err := svc.JWKS()
	if err != nil {
		t.Fatalf("jwks: %v", err)
	}
	var parsed struct {
		Keys []struct {
			Kty, Alg, Kid, N, E string
		} `json:"keys"`
	}
	if err := json.Unmarshal(doc, &parsed); err != nil {
		t.Fatalf("jwks unmarshal: %v", err)
	}
	if len(parsed.Keys) != 1 {
		t.Fatalf("expected 1 key; got %d", len(parsed.Keys))
	}
	k := parsed.Keys[0]
	if k.Kty != "RSA" || k.Alg != "RS256" || k.Kid != svc.SigningKid() || k.N == "" || k.E == "" {
		t.Fatalf("malformed JWK: %+v", k)
	}
}

func TestNewService_LoadsPKCS8PEMAndExtraPublicKey(t *testing.T) {
	// Simulate rotation: sign with key A, but also trust old key B's tokens.
	privA, _ := rsa.GenerateKey(rand.Reader, 2048)
	derA, _ := x509.MarshalPKCS8PrivateKey(privA)
	pemA := string(pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: derA}))

	privB, _ := rsa.GenerateKey(rand.Reader, 2048)
	derBpub, _ := x509.MarshalPKIXPublicKey(&privB.PublicKey)
	pemBpub := string(pem.EncodeToMemory(&pem.Block{Type: "PUBLIC KEY", Bytes: derBpub}))

	svc, generated, err := NewService(Config{
		PrivateKeyPEM:      pemA,
		ExtraPublicKeyPEMs: []string{pemBpub},
		AccessTTL:          time.Minute,
	})
	if err != nil {
		t.Fatalf("NewService: %v", err)
	}
	if generated {
		t.Fatal("must not generate when PEM provided")
	}
	if len(svc.verifyKeys) != 2 {
		t.Fatalf("expected 2 verify keys; got %d", len(svc.verifyKeys))
	}

	// Old service (signing with B) issues a token the new service still accepts.
	derB, _ := x509.MarshalPKCS8PrivateKey(privB)
	pemB := string(pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: derB}))
	oldSvc, _, err := NewService(Config{PrivateKeyPEM: pemB, AccessTTL: time.Minute})
	if err != nil {
		t.Fatalf("old NewService: %v", err)
	}
	raw, _, err := oldSvc.IssueAccessToken(IssueInput{AccountID: uuid.New()})
	if err != nil {
		t.Fatalf("issue: %v", err)
	}
	if _, err := svc.ParseAccessToken(raw); err != nil {
		t.Fatalf("rotated service must accept old key's token: %v", err)
	}
}

func TestGenerateRefreshToken_HashMatchesAndUnique(t *testing.T) {
	rawA, hashA, err := GenerateRefreshToken()
	if err != nil {
		t.Fatalf("generate: %v", err)
	}
	if HashRefreshToken(rawA) != hashA {
		t.Fatal("hash mismatch")
	}
	rawB, _, _ := GenerateRefreshToken()
	if rawA == rawB {
		t.Fatal("two refresh tokens must differ")
	}
}
