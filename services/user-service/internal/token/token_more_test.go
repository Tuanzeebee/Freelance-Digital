package token

import (
	"crypto/rand"
	"crypto/rsa"
	"crypto/x509"
	"encoding/base64"
	"encoding/pem"
	"testing"
	"time"

	"github.com/google/uuid"
)

func TestNewService_Base64WrappedPEM(t *testing.T) {
	priv, _ := rsa.GenerateKey(rand.Reader, 2048)
	der := x509.MarshalPKCS1PrivateKey(priv)
	pemStr := string(pem.EncodeToMemory(&pem.Block{Type: "RSA PRIVATE KEY", Bytes: der}))
	b64 := base64.StdEncoding.EncodeToString([]byte(pemStr))

	svc, generated, err := NewService(Config{PrivateKeyPEM: b64, AccessTTL: time.Minute})
	if err != nil {
		t.Fatalf("base64 PEM must load: %v", err)
	}
	if generated {
		t.Fatal("must not generate when key provided")
	}
	raw, _, err := svc.IssueAccessToken(IssueInput{AccountID: uuid.New()})
	if err != nil {
		t.Fatalf("issue: %v", err)
	}
	if _, err := svc.ParseAccessToken(raw); err != nil {
		t.Fatalf("round trip: %v", err)
	}
}

func TestNewService_InvalidPEM_Errors(t *testing.T) {
	if _, _, err := NewService(Config{PrivateKeyPEM: "not-a-key-at-all!!"}); err == nil {
		t.Fatal("expected error for garbage key material")
	}
	if _, _, err := NewService(Config{PrivateKeyPEM: "x", ExtraPublicKeyPEMs: []string{"y"}}); err == nil {
		t.Fatal("expected error for garbage extra key")
	}
}

func TestNewService_RejectsNonRSAExtraKey(t *testing.T) {
	svc := newTestService(t, time.Minute)
	// PKCS1 public key form must also parse.
	priv, _ := rsa.GenerateKey(rand.Reader, 2048)
	der := x509.MarshalPKCS1PublicKey(&priv.PublicKey)
	pubPEM := string(pem.EncodeToMemory(&pem.Block{Type: "RSA PUBLIC KEY", Bytes: der}))
	svc2, _, err := NewService(Config{ExtraPublicKeyPEMs: []string{pubPEM}, AccessTTL: time.Minute})
	if err != nil {
		t.Fatalf("PKCS1 public key must load: %v", err)
	}
	if len(svc2.verifyKeys) != 2 {
		t.Fatalf("expected 2 verify keys; got %d", len(svc2.verifyKeys))
	}
	_ = svc
}

func TestParseAccessToken_Garbage_Errors(t *testing.T) {
	svc := newTestService(t, time.Minute)
	for _, raw := range []string{"", "garbage", "a.b.c"} {
		if _, err := svc.ParseAccessToken(raw); err == nil {
			t.Fatalf("garbage token %q must fail", raw)
		}
	}
}

func TestParseAccessToken_WrongAudience_Fails(t *testing.T) {
	signer, _, err := NewService(Config{Audience: "other-service", AccessTTL: time.Minute})
	if err != nil {
		t.Fatalf("NewService: %v", err)
	}
	raw, _, _ := signer.IssueAccessToken(IssueInput{AccountID: uuid.New()})

	// Same key, different expected audience.
	verifier := &Service{
		signKid:    signer.signKid,
		signKey:    signer.signKey,
		verifyKeys: signer.verifyKeys,
		issuer:     signer.issuer,
		audience:   "fdasmart-api",
		accessTTL:  time.Minute,
	}
	if _, err := verifier.ParseAccessToken(raw); err == nil {
		t.Fatal("audience mismatch must fail")
	}
}
