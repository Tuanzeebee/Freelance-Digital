package privy

import (
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/rsa"
	"crypto/x509"
	"encoding/json"
	"encoding/pem"
	"errors"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

const testAppID = "app-1"

func genKey(t *testing.T) *ecdsa.PrivateKey {
	t.Helper()
	k, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	return k
}

func pubPEM(t *testing.T, pub any) string {
	t.Helper()
	der, err := x509.MarshalPKIXPublicKey(pub)
	if err != nil {
		t.Fatal(err)
	}
	return string(pem.EncodeToMemory(&pem.Block{Type: "PUBLIC KEY", Bytes: der}))
}

func newTestVerifier(t *testing.T, k *ecdsa.PrivateKey) *Verifier {
	t.Helper()
	v, err := NewVerifier(testAppID, pubPEM(t, &k.PublicKey))
	if err != nil {
		t.Fatal(err)
	}
	return v
}

// claims returns valid access-token claims; a nil value in extra deletes the claim.
func claims(extra jwt.MapClaims) jwt.MapClaims {
	c := jwt.MapClaims{
		"sid": "sess-1",
		"sub": "did:privy:abc",
		"iss": "privy.io",
		"aud": testAppID,
		"exp": time.Now().Add(time.Hour).Unix(),
	}
	for k, v := range extra {
		if v == nil {
			delete(c, k)
		} else {
			c[k] = v
		}
	}
	return c
}

func sign(t *testing.T, m jwt.SigningMethod, key any, c jwt.MapClaims) string {
	t.Helper()
	s, err := jwt.NewWithClaims(m, c).SignedString(key)
	if err != nil {
		t.Fatal(err)
	}
	return s
}

func TestVerifyAccess_ValidToken_ReturnsDID(t *testing.T) {
	k := genKey(t)
	v := newTestVerifier(t, k)
	did, err := v.VerifyAccess(sign(t, jwt.SigningMethodES256, k, claims(nil)))
	if err != nil {
		t.Fatal(err)
	}
	if did != "did:privy:abc" {
		t.Fatalf("did = %q", did)
	}
}

func TestVerifyAccess_RejectsBadTokens(t *testing.T) {
	k := genKey(t)
	v := newTestVerifier(t, k)
	other := genKey(t)

	noneTok, err := jwt.NewWithClaims(jwt.SigningMethodNone, claims(nil)).SignedString(jwt.UnsafeAllowNoneSignatureType)
	if err != nil {
		t.Fatal(err)
	}
	cases := map[string]string{
		"wrong issuer":   sign(t, jwt.SigningMethodES256, k, claims(jwt.MapClaims{"iss": "evil"})),
		"wrong audience": sign(t, jwt.SigningMethodES256, k, claims(jwt.MapClaims{"aud": "other-app"})),
		"expired":        sign(t, jwt.SigningMethodES256, k, claims(jwt.MapClaims{"exp": time.Now().Add(-time.Minute).Unix()})),
		"no exp":         sign(t, jwt.SigningMethodES256, k, claims(jwt.MapClaims{"exp": nil})),
		"empty sub":      sign(t, jwt.SigningMethodES256, k, claims(jwt.MapClaims{"sub": ""})),
		"missing sub":    sign(t, jwt.SigningMethodES256, k, claims(jwt.MapClaims{"sub": nil})),
		"other key":      sign(t, jwt.SigningMethodES256, other, claims(nil)),
		"alg none":       noneTok,
		"HS256":          sign(t, jwt.SigningMethodHS256, []byte("secret"), claims(nil)),
		"not a jwt":      "not.a.jwt",
		"empty":          "",
	}
	for name, tok := range cases {
		t.Run(name, func(t *testing.T) {
			did, err := v.VerifyAccess(tok)
			if !errors.Is(err, ErrInvalidToken) {
				t.Fatalf("err = %v, want ErrInvalidToken", err)
			}
			if did != "" {
				t.Fatalf("did = %q on failure", did)
			}
			if tok != "" && strings.Contains(err.Error(), tok) {
				t.Fatal("error leaks raw token")
			}
		})
	}
}

// I1 (R24): the two kinds are not interchangeable. An access token carries a
// session id and no linked_accounts; an identity token carries linked_accounts.
func TestVerifyAccess_IdentityOrSessionlessToken_Rejected(t *testing.T) {
	k := genKey(t)
	v := newTestVerifier(t, k)
	for name, tok := range map[string]string{
		"identity token":        identityToken(t, k, accounts(t, map[string]any{"type": "email", "address": "a@x.com"})),
		"empty linked_accounts": identityToken(t, k, "[]"),
		"no sid":                sign(t, jwt.SigningMethodES256, k, claims(jwt.MapClaims{"sid": nil})),
		"empty sid":             sign(t, jwt.SigningMethodES256, k, claims(jwt.MapClaims{"sid": ""})),
	} {
		t.Run(name, func(t *testing.T) {
			if did, err := v.VerifyAccess(tok); !errors.Is(err, ErrInvalidToken) || did != "" {
				t.Fatalf("did=%q err=%v; want ErrInvalidToken", did, err)
			}
		})
	}
}

func TestVerifyIdentity_AccessToken_Rejected(t *testing.T) {
	k := genKey(t)
	v := newTestVerifier(t, k)
	if id, err := v.VerifyIdentity(sign(t, jwt.SigningMethodES256, k, claims(nil))); !errors.Is(err, ErrInvalidToken) || id != nil {
		t.Fatalf("id=%v err=%v; want ErrInvalidToken", id, err)
	}
}

func TestVerifyAccess_HS256SignedWithPublicKeyPEM_Rejected(t *testing.T) {
	k := genKey(t)
	v := newTestVerifier(t, k)
	tok := sign(t, jwt.SigningMethodHS256, []byte(pubPEM(t, &k.PublicKey)), claims(nil))
	if _, err := v.VerifyAccess(tok); !errors.Is(err, ErrInvalidToken) {
		t.Fatalf("err = %v", err)
	}
}

func accounts(t *testing.T, list ...map[string]any) string {
	t.Helper()
	b, err := json.Marshal(list)
	if err != nil {
		t.Fatal(err)
	}
	return string(b)
}

func identityToken(t *testing.T, k *ecdsa.PrivateKey, la any) string {
	t.Helper()
	return sign(t, jwt.SigningMethodES256, k, claims(jwt.MapClaims{"linked_accounts": la}))
}

func TestVerifyIdentity_ParsesLinkedAccounts(t *testing.T) {
	k := genKey(t)
	v := newTestVerifier(t, k)
	la := accounts(t,
		map[string]any{"type": "email", "address": "an@gmail.com"},
		map[string]any{"type": "google_oauth", "subject": "g1", "email": "an@gmail.com", "name": "An"},
		map[string]any{"type": "wallet", "address": "0xABCDEF0000000000000000000000000000000001", "chain_type": "ethereum", "wallet_client_type": "privy"},
		map[string]any{"type": "wallet", "address": "0xDEF0000000000000000000000000000000000002", "chain_type": "ethereum", "wallet_client_type": "metamask"},
	)
	id, err := v.VerifyIdentity(identityToken(t, k, la))
	if err != nil {
		t.Fatal(err)
	}
	if id.DID != "did:privy:abc" || id.ContactEmail != "an@gmail.com" || id.DisplayName != "An" {
		t.Fatalf("identity = %+v", id)
	}
	if id.EmbeddedWallet != "0xabcdef0000000000000000000000000000000001" {
		t.Fatalf("wallet = %q", id.EmbeddedWallet)
	}
	if len(id.Methods) != 2 || id.Methods[0].Type != "email" || id.Methods[0].Label != "an@gmail.com" ||
		id.Methods[1].Type != "google_oauth" || id.Methods[1].Label != "an@gmail.com" {
		t.Fatalf("methods = %+v", id.Methods)
	}
}

func TestVerifyIdentity_GitHubPrivateEmail_NoContactEmail(t *testing.T) {
	k := genKey(t)
	v := newTestVerifier(t, k)
	la := accounts(t, map[string]any{"type": "github_oauth", "subject": "9", "username": "anvo", "email": nil})
	id, err := v.VerifyIdentity(identityToken(t, k, la))
	if err != nil {
		t.Fatal(err)
	}
	if id.ContactEmail != "" || id.DisplayName != "anvo" {
		t.Fatalf("identity = %+v", id)
	}
	if len(id.Methods) != 1 || id.Methods[0].Type != "github_oauth" || id.Methods[0].Label != "anvo" {
		t.Fatalf("methods = %+v", id.Methods)
	}
}

func TestVerifyIdentity_Precedence(t *testing.T) {
	k := genKey(t)
	v := newTestVerifier(t, k)
	la := accounts(t,
		map[string]any{"type": "github_oauth", "username": "anvo", "email": "gh@x.com"},
		map[string]any{"type": "google_oauth", "email": "g@x.com", "name": "Gee"},
		map[string]any{"type": "email", "address": "login@x.com"},
	)
	id, err := v.VerifyIdentity(identityToken(t, k, la))
	if err != nil {
		t.Fatal(err)
	}
	if id.ContactEmail != "login@x.com" || id.DisplayName != "Gee" {
		t.Fatalf("identity = %+v", id)
	}
	// Methods are sorted by (Type, Label), not kept in linked_accounts order.
	if len(id.Methods) != 3 || id.Methods[0].Type != "email" || id.Methods[1].Type != "github_oauth" || id.Methods[2].Type != "google_oauth" {
		t.Fatalf("methods = %+v", id.Methods)
	}

	// google email beats github email
	la = accounts(t,
		map[string]any{"type": "github_oauth", "username": "anvo", "email": "gh@x.com"},
		map[string]any{"type": "google_oauth", "email": "g@x.com", "name": "Gee"},
	)
	id, _ = v.VerifyIdentity(identityToken(t, k, la))
	if id.ContactEmail != "g@x.com" {
		t.Fatalf("contact = %q", id.ContactEmail)
	}

	// github only: email used, display name falls back to username
	la = accounts(t, map[string]any{"type": "github_oauth", "username": "anvo", "email": "gh@x.com"})
	id, _ = v.VerifyIdentity(identityToken(t, k, la))
	if id.ContactEmail != "gh@x.com" || id.DisplayName != "anvo" {
		t.Fatalf("identity = %+v", id)
	}

	// email only: display name is the local part
	la = accounts(t, map[string]any{"type": "email", "address": "binh.nguyen@x.com"})
	id, _ = v.VerifyIdentity(identityToken(t, k, la))
	if id.DisplayName != "binh.nguyen" {
		t.Fatalf("display = %q", id.DisplayName)
	}

	// google without email: label falls back to name, no contact email
	la = accounts(t, map[string]any{"type": "google_oauth", "name": "Chi"})
	id, _ = v.VerifyIdentity(identityToken(t, k, la))
	if id.Methods[0].Label != "Chi" || id.ContactEmail != "" {
		t.Fatalf("identity = %+v", id)
	}

	// github without username: label falls back to email
	la = accounts(t, map[string]any{"type": "github_oauth", "email": "gh@x.com"})
	id, _ = v.VerifyIdentity(identityToken(t, k, la))
	if id.Methods[0].Label != "gh@x.com" {
		t.Fatalf("identity = %+v", id)
	}
}

// M1: Privy may return linked_accounts in any order; the same set must give
// the same Methods, or every reordered login reads as a change.
func TestVerifyIdentity_SameMethodsAnyOrder_Equal(t *testing.T) {
	k := genKey(t)
	v := newTestVerifier(t, k)
	gh := map[string]any{"type": "github_oauth", "username": "anvo"}
	g1 := map[string]any{"type": "google_oauth", "email": "b@x.com"}
	g2 := map[string]any{"type": "google_oauth", "email": "a@x.com"}
	em := map[string]any{"type": "email", "address": "login@x.com"}
	a, err := v.VerifyIdentity(identityToken(t, k, accounts(t, gh, g1, em, g2)))
	if err != nil {
		t.Fatal(err)
	}
	b, err := v.VerifyIdentity(identityToken(t, k, accounts(t, g2, em, g1, gh)))
	if err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(a.Methods, b.Methods) {
		t.Fatalf("order leaked into Methods:\n%+v\n%+v", a.Methods, b.Methods)
	}
	if a.Methods[2].Label != "a@x.com" || a.Methods[3].Label != "b@x.com" {
		t.Fatalf("same type sorts by label: %+v", a.Methods)
	}
}

func TestVerifyIdentity_WalletRules(t *testing.T) {
	k := genKey(t)
	v := newTestVerifier(t, k)
	cases := []struct {
		name string
		acc  map[string]any
		want string
	}{
		{"camelCase fields", map[string]any{"type": "wallet", "address": "0xAB", "chainType": "ethereum", "walletClientType": "privy"}, "0xab"},
		{"chain type absent", map[string]any{"type": "wallet", "address": "0xAB", "wallet_client_type": "privy"}, "0xab"},
		{"solana ignored", map[string]any{"type": "wallet", "address": "So1", "chain_type": "solana", "wallet_client_type": "privy"}, ""},
		{"external ignored", map[string]any{"type": "wallet", "address": "0xAB", "chain_type": "ethereum", "wallet_client_type": "metamask"}, ""},
		{"client type absent ignored", map[string]any{"type": "wallet", "address": "0xAB", "chain_type": "ethereum"}, ""},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			id, err := v.VerifyIdentity(identityToken(t, k, accounts(t, c.acc)))
			if err != nil {
				t.Fatal(err)
			}
			if id.EmbeddedWallet != c.want {
				t.Fatalf("wallet = %q, want %q", id.EmbeddedWallet, c.want)
			}
			if len(id.Methods) != 0 {
				t.Fatalf("wallet must not appear in Methods: %+v", id.Methods)
			}
		})
	}
}

func TestVerifyIdentity_MalformedLinkedAccounts_Empty(t *testing.T) {
	k := genKey(t)
	v := newTestVerifier(t, k)
	for name, la := range map[string]any{"garbage": "{not json", "wrong type": 42} {
		t.Run(name, func(t *testing.T) {
			id, err := v.VerifyIdentity(identityToken(t, k, la))
			if err != nil {
				t.Fatal(err)
			}
			if id.DID != "did:privy:abc" || id.ContactEmail != "" || id.DisplayName != "" || id.EmbeddedWallet != "" || len(id.Methods) != 0 {
				t.Fatalf("identity = %+v", id)
			}
		})
	}
}

func TestVerifyIdentity_BadTokens_ErrInvalidToken(t *testing.T) {
	k := genKey(t)
	v := newTestVerifier(t, k)
	la := "[]"
	for name, tok := range map[string]string{
		"wrong issuer": sign(t, jwt.SigningMethodES256, k, claims(jwt.MapClaims{"iss": "evil", "linked_accounts": la})),
		"empty sub":    sign(t, jwt.SigningMethodES256, k, claims(jwt.MapClaims{"sub": "", "linked_accounts": la})),
		"other key":    sign(t, jwt.SigningMethodES256, genKey(t), claims(jwt.MapClaims{"linked_accounts": la})),
	} {
		t.Run(name, func(t *testing.T) {
			id, err := v.VerifyIdentity(tok)
			if !errors.Is(err, ErrInvalidToken) || id != nil {
				t.Fatalf("id=%v err=%v", id, err)
			}
		})
	}
}

func TestNewVerifier_AcceptsEscapedNewlines(t *testing.T) {
	k := genKey(t)
	escaped := strings.ReplaceAll(pubPEM(t, &k.PublicKey), "\n", `\n`)
	if strings.Contains(escaped, "\n") {
		t.Fatal("test setup: expected literal backslash-n only")
	}
	v, err := NewVerifier(testAppID, escaped)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := v.VerifyAccess(sign(t, jwt.SigningMethodES256, k, claims(nil))); err != nil {
		t.Fatal(err)
	}
}

func TestNewVerifier_RejectsNonP256Key(t *testing.T) {
	rk, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	p384, err := ecdsa.GenerateKey(elliptic.P384(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	for name, pemStr := range map[string]string{
		"rsa":     pubPEM(t, &rk.PublicKey),
		"p384":    pubPEM(t, &p384.PublicKey),
		"garbage": "not a pem",
		"empty":   "",
	} {
		t.Run(name, func(t *testing.T) {
			if _, err := NewVerifier(testAppID, pemStr); err == nil {
				t.Fatal("expected error")
			}
		})
	}
	k := genKey(t)
	if _, err := NewVerifier("", pubPEM(t, &k.PublicKey)); err == nil {
		t.Fatal("empty appID must be rejected")
	}
}
