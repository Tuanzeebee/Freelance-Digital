package goauth

import (
	"crypto/ed25519"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
)

// Generation receipts (ADR-060 §9): billing signs that a Prova AI run succeeded and was settled,
// so job-service and asset-service create a draft from it without calling billing.
const (
	ReceiptType          = "prova-gen-receipt+jwt"
	ReceiptIssuer        = "prova/billing-service"
	ReceiptSchemaVersion = 1
	receiptLeeway        = 60 * time.Second
)

// Receipt errors; each maps to its own API code, none says which key or claim was wrong.
var (
	ErrReceiptInvalid        = errors.New("receipt invalid")
	ErrReceiptExpired        = errors.New("receipt expired")
	ErrReceiptWrongAction    = errors.New("receipt for another action")
	ErrReceiptWrongAccount   = errors.New("receipt for another account")
	ErrReceiptOutputMismatch = errors.New("output does not match the receipt")
)

// ReceiptAudience is the service that accepts a receipt of this action; empty = not draftable.
func ReceiptAudience(action string) string {
	switch action {
	case "job_import":
		return "job-service"
	case "asset_draft_fill":
		return "asset-service"
	}
	return ""
}

// ReceiptClaims is the receipt payload: sub = account, jti = generation id.
type ReceiptClaims struct {
	SV  int    `json:"sv"`
	Act string `json:"act"`
	St  string `json:"st"`
	OH  string `json:"oh"`
	jwt.RegisteredClaims
}

// OutputHash is the lowercase hex SHA-256 of the output's UTF-8 bytes, exactly as stored.
func OutputHash(output string) string {
	sum := sha256.Sum256([]byte(output))
	return hex.EncodeToString(sum[:])
}

// ReceiptKeyID is the first 16 hex chars of sha256(public key).
func ReceiptKeyID(pub ed25519.PublicKey) string {
	sum := sha256.Sum256(pub)
	return hex.EncodeToString(sum[:])[:16]
}

// SignReceipt signs c as a compact EdDSA JWS with the receipt typ and kid.
func SignReceipt(priv ed25519.PrivateKey, kid string, c ReceiptClaims) (string, error) {
	t := jwt.NewWithClaims(jwt.SigningMethodEdDSA, c)
	t.Header["typ"] = ReceiptType
	t.Header["kid"] = kid
	s, err := t.SignedString(priv)
	if err != nil {
		return "", fmt.Errorf("goauth.SignReceipt: %w", err)
	}
	return s, nil
}

// ParseReceiptPublicKeys reads GEN_RECEIPT_PUBLIC_KEYS: {"kid": "<base64 raw 32-byte key>"}.
func ParseReceiptPublicKeys(jsonEnv string) (map[string]ed25519.PublicKey, error) {
	var raw map[string]string
	if err := json.Unmarshal([]byte(jsonEnv), &raw); err != nil {
		return nil, fmt.Errorf("goauth.ParseReceiptPublicKeys: %w", err)
	}
	keys := make(map[string]ed25519.PublicKey, len(raw))
	for kid, b64 := range raw {
		b, err := base64.StdEncoding.DecodeString(b64)
		if err != nil || len(b) != ed25519.PublicKeySize {
			return nil, fmt.Errorf("goauth.ParseReceiptPublicKeys: key %q is not a base64 Ed25519 public key", kid)
		}
		keys[kid] = ed25519.PublicKey(b)
	}
	if len(keys) == 0 {
		return nil, errors.New("goauth.ParseReceiptPublicKeys: no keys")
	}
	return keys, nil
}

// ReceiptVerifier checks receipts for one audience (this service) with static public keys.
type ReceiptVerifier struct {
	Keys     map[string]ed25519.PublicKey
	Audience string
	Now      func() time.Time
}

// Verify runs the ADR-060 §9.2 checks in order and returns the claims of a usable receipt.
func (v *ReceiptVerifier) Verify(raw, output string, accountID uuid.UUID, action string) (*ReceiptClaims, error) {
	now := time.Now
	if v.Now != nil {
		now = v.Now
	}
	var c ReceiptClaims
	_, err := jwt.ParseWithClaims(raw, &c, func(t *jwt.Token) (any, error) {
		if t.Header["typ"] != ReceiptType {
			return nil, ErrReceiptInvalid
		}
		kid, _ := t.Header["kid"].(string)
		key, ok := v.Keys[kid]
		if !ok {
			return nil, ErrReceiptInvalid
		}
		return key, nil
	}, jwt.WithValidMethods([]string{jwt.SigningMethodEdDSA.Alg()}), jwt.WithIssuer(ReceiptIssuer),
		jwt.WithAudience(v.Audience), jwt.WithLeeway(receiptLeeway), jwt.WithIssuedAt(), jwt.WithExpirationRequired(),
		jwt.WithTimeFunc(now))
	switch {
	case errors.Is(err, jwt.ErrTokenExpired):
		return nil, ErrReceiptExpired
	case err != nil:
		return nil, ErrReceiptInvalid
	case c.SV != ReceiptSchemaVersion, c.St != "succeeded", c.IssuedAt == nil:
		return nil, ErrReceiptInvalid
	case c.Act != action:
		return nil, ErrReceiptWrongAction
	case c.Subject != accountID.String():
		return nil, ErrReceiptWrongAccount
	case c.OH != OutputHash(output):
		return nil, ErrReceiptOutputMismatch
	}
	return &c, nil
}
