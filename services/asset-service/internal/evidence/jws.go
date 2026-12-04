package evidence

import (
	"bytes"
	"crypto/ed25519"
	"crypto/x509"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"
)

// ErrInvalid: the receipt is malformed, of another type, signed by an unknown key or changed.
// It never says which, so a forger learns nothing.
var ErrInvalid = errors.New("evidence: invalid receipt")

// header is the only header a receipt may carry; other fields or algorithms are refused.
type header struct {
	Alg string `json:"alg"`
	Typ string `json:"typ"`
	Kid string `json:"kid"`
}

var b64 = base64.RawURLEncoding

// Sign returns c as a compact EdDSA JWS. Written with the standard library so the browser and
// the verify script can re-implement it exactly: base64url(header).base64url(payload).base64url(sig).
func Sign(priv ed25519.PrivateKey, c Claims) (string, error) {
	pub, ok := priv.Public().(ed25519.PublicKey)
	if !ok {
		return "", fmt.Errorf("evidence.Sign: not an Ed25519 key")
	}
	h, err := json.Marshal(header{Alg: "EdDSA", Typ: Type, Kid: goauth.ReceiptKeyID(pub)})
	if err != nil {
		return "", fmt.Errorf("evidence.Sign: %w", err)
	}
	p, err := json.Marshal(c)
	if err != nil {
		return "", fmt.Errorf("evidence.Sign: %w", err)
	}
	in := b64.EncodeToString(h) + "." + b64.EncodeToString(p)
	return in + "." + b64.EncodeToString(ed25519.Sign(priv, []byte(in))), nil
}

// Verify checks a receipt against the published keys and returns its claims.
func Verify(keys map[string]ed25519.PublicKey, raw string) (*Claims, error) {
	parts := strings.Split(raw, ".")
	if len(parts) != 3 {
		return nil, ErrInvalid
	}
	hb, err1 := b64.DecodeString(parts[0])
	pb, err2 := b64.DecodeString(parts[1])
	sig, err3 := b64.DecodeString(parts[2])
	if err1 != nil || err2 != nil || err3 != nil {
		return nil, ErrInvalid
	}
	var h header
	if strictDecode(hb, &h) != nil || h.Alg != "EdDSA" || h.Typ != Type {
		return nil, ErrInvalid
	}
	key, ok := keys[h.Kid]
	if !ok || len(sig) != ed25519.SignatureSize || !ed25519.Verify(key, []byte(parts[0]+"."+parts[1]), sig) {
		return nil, ErrInvalid
	}
	var c Claims
	if strictDecode(pb, &c) != nil || c.V != SchemaVersion || c.Iss != Issuer {
		return nil, ErrInvalid
	}
	return &c, nil
}

func strictDecode(b []byte, v any) error {
	d := json.NewDecoder(bytes.NewReader(b))
	d.DisallowUnknownFields()
	if err := d.Decode(v); err != nil {
		return err
	}
	if d.More() {
		return errors.New("trailing data")
	}
	return nil
}

// ParsePrivate reads EVIDENCE_SIGNING_KEY: base64 of an Ed25519 PKCS#8 DER key, as printed by
// scripts/gen-receipt-key.sh --evidence.
func ParsePrivate(s string) (ed25519.PrivateKey, error) {
	der, err := base64.StdEncoding.DecodeString(strings.TrimSpace(s))
	if err != nil {
		return nil, fmt.Errorf("evidence.ParsePrivate: not base64")
	}
	k, err := x509.ParsePKCS8PrivateKey(der)
	if err != nil {
		return nil, fmt.Errorf("evidence.ParsePrivate: not PKCS#8")
	}
	priv, ok := k.(ed25519.PrivateKey)
	if !ok {
		return nil, fmt.Errorf("evidence.ParsePrivate: not an Ed25519 key")
	}
	return priv, nil
}
