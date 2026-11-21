package goauth

import (
	"crypto/ed25519"
	"crypto/rand"
	"crypto/rsa"
	"encoding/base64"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
)

type receiptFixture struct {
	priv   ed25519.PrivateKey
	pub    ed25519.PublicKey
	kid    string
	acct   uuid.UUID
	output string
	now    time.Time
}

func newReceiptFixture(t *testing.T) *receiptFixture {
	t.Helper()
	pub, priv, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	return &receiptFixture{priv: priv, pub: pub, kid: ReceiptKeyID(pub), acct: uuid.New(),
		output: `{"title":"Thiết kế logo quán cà phê","budget":{"status":"unclear"}}`, now: time.Unix(1_800_000_000, 0)}
}

func (f *receiptFixture) claims() ReceiptClaims {
	return ReceiptClaims{SV: 1, Act: "job_import", St: "succeeded", OH: OutputHash(f.output),
		RegisteredClaims: jwt.RegisteredClaims{Issuer: ReceiptIssuer, Audience: jwt.ClaimStrings{"job-service"},
			Subject: f.acct.String(), ID: uuid.NewString(), IssuedAt: jwt.NewNumericDate(f.now),
			ExpiresAt: jwt.NewNumericDate(f.now.Add(24 * time.Hour))}}
}

func (f *receiptFixture) sign(t *testing.T, c ReceiptClaims) string {
	t.Helper()
	s, err := SignReceipt(f.priv, f.kid, c)
	if err != nil {
		t.Fatal(err)
	}
	return s
}

func (f *receiptFixture) verifier(at time.Time) *ReceiptVerifier {
	return &ReceiptVerifier{Keys: map[string]ed25519.PublicKey{f.kid: f.pub}, Audience: "job-service", Now: func() time.Time { return at }}
}

func (f *receiptFixture) verify(raw string, at time.Time) error {
	_, err := f.verifier(at).Verify(raw, f.output, f.acct, "job_import")
	return err
}

func TestVerifyReceipt_Valid_OK(t *testing.T) {
	f := newReceiptFixture(t)
	c, err := f.verifier(f.now.Add(time.Hour)).Verify(f.sign(t, f.claims()), f.output, f.acct, "job_import")
	if err != nil || c.Act != "job_import" {
		t.Fatalf("c=%+v err=%v", c, err)
	}
}

func TestVerifyReceipt_AlgNone_Invalid(t *testing.T) {
	f := newReceiptFixture(t)
	tok := jwt.NewWithClaims(jwt.SigningMethodNone, f.claims())
	tok.Header["typ"], tok.Header["kid"] = ReceiptType, f.kid
	raw, _ := tok.SignedString(jwt.UnsafeAllowNoneSignatureType)
	if err := f.verify(raw, f.now); !errors.Is(err, ErrReceiptInvalid) {
		t.Fatal(err)
	}
}

func TestVerifyReceipt_HS256WithPublicKeyAsSecret_Invalid(t *testing.T) {
	f := newReceiptFixture(t)
	tok := jwt.NewWithClaims(jwt.SigningMethodHS256, f.claims())
	tok.Header["typ"], tok.Header["kid"] = ReceiptType, f.kid
	raw, _ := tok.SignedString([]byte(f.pub))
	if err := f.verify(raw, f.now); !errors.Is(err, ErrReceiptInvalid) {
		t.Fatal(err)
	}
}

func TestVerifyReceipt_RS256_Invalid(t *testing.T) {
	f := newReceiptFixture(t)
	rk, _ := rsa.GenerateKey(rand.Reader, 2048)
	tok := jwt.NewWithClaims(jwt.SigningMethodRS256, f.claims())
	tok.Header["typ"], tok.Header["kid"] = ReceiptType, f.kid
	raw, _ := tok.SignedString(rk)
	if err := f.verify(raw, f.now); !errors.Is(err, ErrReceiptInvalid) {
		t.Fatal(err)
	}
}

func TestVerifyReceipt_UnknownKid_Invalid(t *testing.T) {
	f := newReceiptFixture(t)
	raw, _ := SignReceipt(f.priv, "0000000000000000", f.claims())
	if err := f.verify(raw, f.now); !errors.Is(err, ErrReceiptInvalid) {
		t.Fatal(err)
	}
}

func TestVerifyReceipt_WrongTyp_Invalid(t *testing.T) {
	f := newReceiptFixture(t)
	tok := jwt.NewWithClaims(jwt.SigningMethodEdDSA, f.claims())
	tok.Header["typ"], tok.Header["kid"] = "JWT", f.kid
	raw, _ := tok.SignedString(f.priv)
	if err := f.verify(raw, f.now); !errors.Is(err, ErrReceiptInvalid) {
		t.Fatal(err)
	}
}

func TestVerifyReceipt_ClaimCases(t *testing.T) {
	f := newReceiptFixture(t)
	for name, tc := range map[string]struct {
		edit func(*ReceiptClaims)
		at   time.Time
		want error
	}{
		"wrong aud":       {func(c *ReceiptClaims) { c.Audience = jwt.ClaimStrings{"asset-service"} }, f.now, ErrReceiptInvalid},
		"wrong iss":       {func(c *ReceiptClaims) { c.Issuer = "someone" }, f.now, ErrReceiptInvalid},
		"sv 2":            {func(c *ReceiptClaims) { c.SV = 2 }, f.now, ErrReceiptInvalid},
		"expired":         {func(*ReceiptClaims) {}, f.now.Add(24*time.Hour + 61*time.Second), ErrReceiptExpired},
		"future iat":      {func(c *ReceiptClaims) { c.IssuedAt = jwt.NewNumericDate(f.now.Add(2 * time.Minute)) }, f.now, ErrReceiptInvalid},
		"no exp":          {func(c *ReceiptClaims) { c.ExpiresAt = nil }, f.now, ErrReceiptInvalid},
		"status failed":   {func(c *ReceiptClaims) { c.St = "failed" }, f.now, ErrReceiptInvalid},
		"wrong action":    {func(c *ReceiptClaims) { c.Act = "asset_draft_fill" }, f.now, ErrReceiptWrongAction},
		"other account":   {func(c *ReceiptClaims) { c.Subject = uuid.NewString() }, f.now, ErrReceiptWrongAccount},
		"within skew exp": {func(*ReceiptClaims) {}, f.now.Add(24*time.Hour + 30*time.Second), nil},
	} {
		t.Run(name, func(t *testing.T) {
			c := f.claims()
			tc.edit(&c)
			if err := f.verify(f.sign(t, c), tc.at); !errors.Is(err, tc.want) {
				t.Fatalf("err %v want %v", err, tc.want)
			}
		})
	}
}

func TestVerifyReceipt_OutputChanged_OutputMismatch(t *testing.T) {
	f := newReceiptFixture(t)
	raw := f.sign(t, f.claims())
	v := f.verifier(f.now)
	for name, out := range map[string]string{
		"one byte":         f.output[:len(f.output)-2] + "X}",
		"trailing newline": f.output + "\n",
		"nfd accents":      "{\"title\":\"Thiết kế logo quán cà phê\",\"budget\":{\"status\":\"unclear\"}}",
	} {
		if _, err := v.Verify(raw, out, f.acct, "job_import"); !errors.Is(err, ErrReceiptOutputMismatch) {
			t.Errorf("%s: %v", name, err)
		}
	}
}

func TestVerifyReceipt_TamperedPayload_Invalid(t *testing.T) {
	f := newReceiptFixture(t)
	raw := f.sign(t, f.claims())
	other := f.claims()
	other.Subject = uuid.NewString()
	forged := f.sign(t, other)
	// Header and signature of one receipt, payload of another.
	p1, p2 := strings.Split(raw, "."), strings.Split(forged, ".")
	if err := f.verify(p1[0]+"."+p2[1]+"."+p1[2], f.now); !errors.Is(err, ErrReceiptInvalid) {
		t.Fatal(err)
	}
}

func TestVerifyReceipt_RotationOldAndNewKid_BothVerify(t *testing.T) {
	old, cur := newReceiptFixture(t), newReceiptFixture(t)
	cur.acct, cur.output = old.acct, old.output
	v := &ReceiptVerifier{Keys: map[string]ed25519.PublicKey{old.kid: old.pub, cur.kid: cur.pub}, Audience: "job-service",
		Now: func() time.Time { return old.now }}
	for _, f := range []*receiptFixture{old, cur} {
		if _, err := v.Verify(f.sign(t, f.claims()), f.output, f.acct, "job_import"); err != nil {
			t.Fatalf("kid %s: %v", f.kid, err)
		}
	}
}

func TestParseReceiptPublicKeys_Cases(t *testing.T) {
	f := newReceiptFixture(t)
	keys, err := ParseReceiptPublicKeys(`{"` + f.kid + `":"` + base64.StdEncoding.EncodeToString(f.pub) + `"}`)
	if err != nil || len(keys) != 1 {
		t.Fatalf("keys=%v err=%v", keys, err)
	}
	for _, bad := range []string{``, `{}`, `{"k":"short"}`, `{"k":"` + base64.StdEncoding.EncodeToString([]byte("sixteen bytes!!!")) + `"}`} {
		if _, err := ParseReceiptPublicKeys(bad); err == nil {
			t.Errorf("%q accepted", bad)
		}
	}
}
