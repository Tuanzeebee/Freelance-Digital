package evidence

import (
	"crypto/ed25519"
	"crypto/rand"
	"crypto/x509"
	"encoding/base64"
	"encoding/json"
	"os"
	"strings"
	"testing"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
)

func testKey(t *testing.T) (ed25519.PrivateKey, map[string]ed25519.PublicKey, string) {
	t.Helper()
	pub, priv, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	kid := goauth.ReceiptKeyID(pub)
	return priv, map[string]ed25519.PublicKey{kid: pub}, kid
}

func testClaims() Claims {
	return Claims{
		V: 1, JTI: "0b3e7a52-2f1e-4f53-9f0a-6b1c5b2d7e11", Iss: Issuer, Iat: 1796000000, Level: entity.LevelChecks,
		Subject: Subject{AssetID: "5c0b6a52-2f1e-4f53-9f0a-6b1c5b2d7e11", Version: 1, ContentHash: strings.Repeat("ab", 32),
			FileRoot: strings.Repeat("cd", 32), FileCount: 11, SizeBytes: 2048},
		Checks:     []entity.Check{{ID: "archive", Status: entity.CheckPassed, Coverage: entity.CoverageFull, Checked: map[string]int64{"files": 11}, Skipped: map[string]int64{}, NotChecked: []string{}, Evidence: "rescan", DoesNotProve: []string{"content_usefulness"}}},
		NotChecked: []string{"build"},
		Runner:     Runner{Name: "asset-worker", Build: "dev"},
	}
}

// part replaces one dot-separated part of a compact JWS.
func part(raw string, i int, b []byte) string {
	p := strings.Split(raw, ".")
	p[i] = base64.RawURLEncoding.EncodeToString(b)
	return strings.Join(p, ".")
}

func TestSignVerify_RoundTrip(t *testing.T) {
	priv, keys, kid := testKey(t)
	raw, err := Sign(priv, testClaims())
	if err != nil {
		t.Fatal(err)
	}
	head, _ := base64.RawURLEncoding.DecodeString(strings.Split(raw, ".")[0])
	if string(head) != `{"alg":"EdDSA","typ":"prova-evidence+jwt","kid":"`+kid+`"}` {
		t.Fatalf("header %s", head)
	}
	c, err := Verify(keys, raw)
	if err != nil || c.Subject.FileCount != 11 || c.Checks[0].ID != "archive" {
		t.Fatalf("%+v %v", c, err)
	}
}

func TestVerify_AlgNone_Refused(t *testing.T) {
	priv, keys, kid := testKey(t)
	raw, _ := Sign(priv, testClaims())
	forged := part(raw, 0, []byte(`{"alg":"none","typ":"prova-evidence+jwt","kid":"`+kid+`"}`))
	if _, err := Verify(keys, strings.Join(strings.Split(forged, ".")[:2], ".")+"."); err == nil {
		t.Fatal("alg none accepted")
	}
	if _, err := Verify(keys, forged); err == nil {
		t.Fatal("alg none header with a signature accepted")
	}
}

func TestVerify_HS256WithPublicKey_Refused(t *testing.T) {
	priv, keys, kid := testKey(t)
	raw, _ := Sign(priv, testClaims())
	if _, err := Verify(keys, part(raw, 0, []byte(`{"alg":"HS256","typ":"prova-evidence+jwt","kid":"`+kid+`"}`))); err == nil {
		t.Fatal("HS256 header accepted")
	}
}

func TestVerify_WrongTyp_Refused(t *testing.T) {
	priv, keys, kid := testKey(t)
	head := []byte(`{"alg":"EdDSA","typ":"prova-gen-receipt+jwt","kid":"` + kid + `"}`)
	body, _ := json.Marshal(testClaims())
	in := base64.RawURLEncoding.EncodeToString(head) + "." + base64.RawURLEncoding.EncodeToString(body)
	raw := in + "." + base64.RawURLEncoding.EncodeToString(ed25519.Sign(priv, []byte(in)))
	if _, err := Verify(keys, raw); err == nil {
		t.Fatal("a correctly signed token of another type was accepted")
	}
}

func TestVerify_UnknownKid_Refused(t *testing.T) {
	priv, _, _ := testKey(t)
	_, other, _ := testKey(t)
	raw, _ := Sign(priv, testClaims())
	if _, err := Verify(other, raw); err == nil {
		t.Fatal("unknown kid accepted")
	}
}

func TestVerify_RotatedKey_StillVerifies(t *testing.T) {
	oldPriv, oldKeys, _ := testKey(t)
	_, newKeys, _ := testKey(t)
	raw, _ := Sign(oldPriv, testClaims())
	for kid, k := range oldKeys {
		newKeys[kid] = k // rotated-out keys stay published
	}
	if _, err := Verify(newKeys, raw); err != nil {
		t.Fatalf("old receipt after rotation: %v", err)
	}
}

func TestVerify_EachFieldTampered_Refused(t *testing.T) {
	priv, keys, _ := testKey(t)
	raw, _ := Sign(priv, testClaims())
	body, _ := base64.RawURLEncoding.DecodeString(strings.Split(raw, ".")[1])
	var m map[string]any
	if err := json.Unmarshal(body, &m); err != nil {
		t.Fatal(err)
	}
	for k := range m {
		changed := map[string]any{}
		for kk, vv := range m {
			changed[kk] = vv
		}
		changed[k] = "tampered"
		b, _ := json.Marshal(changed)
		if _, err := Verify(keys, part(raw, 1, b)); err == nil {
			t.Errorf("payload field %q changed and still verified", k)
		}
	}
	if len(m) < 9 {
		t.Fatalf("only %d payload fields", len(m))
	}
}

func TestVerify_Malformed_Refused(t *testing.T) {
	_, keys, _ := testKey(t)
	for _, raw := range []string{"", "a.b", "a.b.c.d", "!!.@@.##", strings.Repeat("a", 10)} {
		if _, err := Verify(keys, raw); err == nil {
			t.Errorf("%q accepted", raw)
		}
	}
}

func TestVerify_WrongIssuerOrVersion_Refused(t *testing.T) {
	priv, keys, _ := testKey(t)
	for _, mut := range []func(*Claims){func(c *Claims) { c.Iss = "prova/billing-service" }, func(c *Claims) { c.V = 2 }} {
		c := testClaims()
		mut(&c)
		raw, _ := Sign(priv, c)
		if _, err := Verify(keys, raw); err == nil {
			t.Errorf("%+v accepted", c)
		}
	}
}

func TestParsePrivate_PKCS8Base64(t *testing.T) {
	_, priv, _ := ed25519.GenerateKey(rand.Reader)
	der, _ := x509.MarshalPKCS8PrivateKey(priv)
	got, err := ParsePrivate(base64.StdEncoding.EncodeToString(der))
	if err != nil || !got.Equal(priv) {
		t.Fatalf("%v", err)
	}
	if _, err := ParsePrivate("not a key"); err == nil {
		t.Fatal("garbage accepted")
	}
}

// testdata/jws.json: a receipt signed by a fixed test key (seed 0x01..0x20). Ed25519 is
// deterministic, so Go must keep producing these exact bytes; the web app and the verify
// script check the same receipt.
func TestSign_GoldenVector(t *testing.T) {
	b, err := os.ReadFile("testdata/jws.json")
	if err != nil {
		t.Fatal(err)
	}
	var v struct {
		PublicKey string `json:"public_key"`
		Kid       string `json:"kid"`
		JWS       string `json:"jws"`
	}
	if err := json.Unmarshal(b, &v); err != nil {
		t.Fatal(err)
	}
	seed := make([]byte, ed25519.SeedSize)
	for i := range seed {
		seed[i] = byte(i + 1)
	}
	priv := ed25519.NewKeyFromSeed(seed)
	pub := priv.Public().(ed25519.PublicKey)
	raw, err := Sign(priv, testClaims())
	if err != nil {
		t.Fatal(err)
	}
	if raw != v.JWS || goauth.ReceiptKeyID(pub) != v.Kid || base64.StdEncoding.EncodeToString(pub) != v.PublicKey {
		t.Fatalf("golden receipt changed:\n{\"public_key\":%q,\"kid\":%q,\"jws\":%q}",
			base64.StdEncoding.EncodeToString(pub), goauth.ReceiptKeyID(pub), raw)
	}
}
