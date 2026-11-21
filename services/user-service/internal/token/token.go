// Package token implements the access/refresh token design from
// 01_AUTH_WALLET.md §3: RS256 JWTs with kid-based key rotation exposed via
// JWKS, and opaque random refresh tokens persisted only as SHA-256 hashes.
package token

import (
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"encoding/pem"
	"errors"
	"fmt"
	"math/big"
	"strings"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
)

// AccessClaims carries the bare minimum for downstream services to authorize
// offline plus the spec §3.1 fields: tv (token_version, checked only at
// /auth/refresh) and amr (authentication methods used).
type AccessClaims struct {
	AccountID    uuid.UUID `json:"account_id"`
	Username     string    `json:"username,omitempty"`
	Roles        []string  `json:"roles,omitempty"`
	Permissions  []string  `json:"permissions,omitempty"`
	TokenVersion int       `json:"tv"`
	AMR          []string  `json:"amr,omitempty"`
	Wallet       string    `json:"wallet,omitempty"`
	jwt.RegisteredClaims
}

// IssueInput bundles everything signed into a new access token.
type IssueInput struct {
	AccountID    uuid.UUID
	Username     string
	Roles        []string
	Permissions  []string
	TokenVersion int
	AMR          []string
	Wallet       string
}

// Service signs with one active RSA key and verifies against every known key
// (active + previous), enabling zero-downtime rotation.
type Service struct {
	signKid    string
	signKey    *rsa.PrivateKey
	verifyKeys map[string]*rsa.PublicKey
	issuer     string
	audience   string
	accessTTL  time.Duration
}

// Config for NewService. PrivateKeyPEM may be raw PEM or base64-encoded PEM
// (convenient for single-line env vars). ExtraPublicKeyPEMs are previous keys
// kept only for verification during rotation.
type Config struct {
	PrivateKeyPEM      string
	ExtraPublicKeyPEMs []string
	Issuer             string
	Audience           string
	AccessTTL          time.Duration
}

// ErrEphemeralKey is a sentinel wrapped into NewService's second return so
// callers can warn when a dev-only generated key is in use.

// NewService builds the token service. When cfg.PrivateKeyPEM is empty it
// generates an ephemeral RSA-2048 keypair — acceptable ONLY for local dev
// (all tokens die on restart); generated is true in that case so the caller
// can log a warning.
func NewService(cfg Config) (svc *Service, generated bool, err error) {
	if cfg.Issuer == "" {
		cfg.Issuer = "freelance-digital/user-service"
	}
	if cfg.Audience == "" {
		cfg.Audience = "fdasmart-api"
	}
	if cfg.AccessTTL <= 0 {
		cfg.AccessTTL = 15 * time.Minute
	}

	var priv *rsa.PrivateKey
	if strings.TrimSpace(cfg.PrivateKeyPEM) == "" {
		priv, err = rsa.GenerateKey(rand.Reader, 2048)
		if err != nil {
			return nil, false, fmt.Errorf("token.NewService: generate ephemeral key: %w", err)
		}
		generated = true
	} else {
		priv, err = parsePrivateKeyPEM(cfg.PrivateKeyPEM)
		if err != nil {
			return nil, false, fmt.Errorf("token.NewService: %w", err)
		}
	}

	kid, err := keyID(&priv.PublicKey)
	if err != nil {
		return nil, false, fmt.Errorf("token.NewService: %w", err)
	}
	verify := map[string]*rsa.PublicKey{kid: &priv.PublicKey}
	for _, pemStr := range cfg.ExtraPublicKeyPEMs {
		pub, err := parsePublicKeyPEM(pemStr)
		if err != nil {
			return nil, false, fmt.Errorf("token.NewService: extra public key: %w", err)
		}
		extraKid, err := keyID(pub)
		if err != nil {
			return nil, false, fmt.Errorf("token.NewService: %w", err)
		}
		verify[extraKid] = pub
	}

	return &Service{
		signKid:    kid,
		signKey:    priv,
		verifyKeys: verify,
		issuer:     cfg.Issuer,
		audience:   cfg.Audience,
		accessTTL:  cfg.AccessTTL,
	}, generated, nil
}

// SigningKey returns the active RSA key and its kid, so the MCP authorization server
// (ADR-060) signs its access tokens with the same keys this service publishes in its JWKS.
func (s *Service) SigningKey() (*rsa.PrivateKey, string) { return s.signKey, s.signKid }

// AccessTTL returns the configured access-token lifetime.
func (s *Service) AccessTTL() time.Duration { return s.accessTTL }

// IssueAccessToken signs a short-lived RS256 JWT.
func (s *Service) IssueAccessToken(in IssueInput) (string, time.Time, error) {
	now := time.Now().UTC()
	expiry := now.Add(s.accessTTL)
	jti, err := uuid.NewV7()
	if err != nil {
		return "", time.Time{}, fmt.Errorf("token.IssueAccessToken: jti: %w", err)
	}
	claims := AccessClaims{
		AccountID:    in.AccountID,
		Username:     in.Username,
		Roles:        in.Roles,
		Permissions:  in.Permissions,
		TokenVersion: in.TokenVersion,
		AMR:          in.AMR,
		Wallet:       in.Wallet,
		RegisteredClaims: jwt.RegisteredClaims{
			Subject:   in.AccountID.String(),
			Issuer:    s.issuer,
			Audience:  jwt.ClaimStrings{s.audience},
			IssuedAt:  jwt.NewNumericDate(now),
			NotBefore: jwt.NewNumericDate(now),
			ExpiresAt: jwt.NewNumericDate(expiry),
			ID:        jti.String(),
		},
	}
	tok := jwt.NewWithClaims(jwt.SigningMethodRS256, claims)
	tok.Header["kid"] = s.signKid
	signed, err := tok.SignedString(s.signKey)
	if err != nil {
		return "", time.Time{}, fmt.Errorf("token.IssueAccessToken: %w", err)
	}
	return signed, expiry, nil
}

// ParseAccessToken validates signature (via kid lookup), issuer, audience and
// expiry, returning the claims.
func (s *Service) ParseAccessToken(raw string) (*AccessClaims, error) {
	claims := &AccessClaims{}
	tok, err := jwt.ParseWithClaims(raw, claims, func(t *jwt.Token) (any, error) {
		if _, ok := t.Method.(*jwt.SigningMethodRSA); !ok {
			return nil, fmt.Errorf("unexpected signing method: %v", t.Header["alg"])
		}
		kid, _ := t.Header["kid"].(string)
		pub, ok := s.verifyKeys[kid]
		if !ok {
			return nil, fmt.Errorf("unknown kid %q", kid)
		}
		return pub, nil
	},
		jwt.WithIssuer(s.issuer),
		jwt.WithAudience(s.audience),
		jwt.WithExpirationRequired(),
	)
	if err != nil {
		return nil, fmt.Errorf("token.ParseAccessToken: %w", err)
	}
	if !tok.Valid {
		return nil, errors.New("token.ParseAccessToken: token invalid")
	}
	return claims, nil
}

// jwk is one entry of the JWKS document.
type jwk struct {
	Kty string `json:"kty"`
	Use string `json:"use"`
	Alg string `json:"alg"`
	Kid string `json:"kid"`
	N   string `json:"n"`
	E   string `json:"e"`
}

// JWKS renders every verification key as a JSON Web Key Set for
// GET /.well-known/jwks.json (spec §1 rule 2 — offline verification).
func (s *Service) JWKS() ([]byte, error) {
	keys := make([]jwk, 0, len(s.verifyKeys))
	for kid, pub := range s.verifyKeys {
		keys = append(keys, jwk{
			Kty: "RSA",
			Use: "sig",
			Alg: "RS256",
			Kid: kid,
			N:   base64.RawURLEncoding.EncodeToString(pub.N.Bytes()),
			E:   base64.RawURLEncoding.EncodeToString(big.NewInt(int64(pub.E)).Bytes()),
		})
	}
	out, err := json.Marshal(map[string]any{"keys": keys})
	if err != nil {
		return nil, fmt.Errorf("token.JWKS: %w", err)
	}
	return out, nil
}

// SigningKid exposes the active kid (used by tests and the checkpoint demo).
func (s *Service) SigningKid() string { return s.signKid }

// GenerateRefreshToken returns (raw, sha256_hex). The raw opaque token goes to
// the client; only the hex hash is persisted (spec §3.2).
func GenerateRefreshToken() (raw string, hash string, err error) {
	buf := make([]byte, 32)
	if _, err = rand.Read(buf); err != nil {
		return "", "", fmt.Errorf("token.GenerateRefreshToken: %w", err)
	}
	raw = base64.RawURLEncoding.EncodeToString(buf)
	return raw, HashRefreshToken(raw), nil
}

// HashRefreshToken is the hex-encoded SHA-256 of the raw token.
func HashRefreshToken(raw string) string {
	sum := sha256.Sum256([]byte(raw))
	return hex.EncodeToString(sum[:])
}

// keyID derives a stable kid from the SHA-256 of the public key DER.
func keyID(pub *rsa.PublicKey) (string, error) {
	der, err := x509.MarshalPKIXPublicKey(pub)
	if err != nil {
		return "", fmt.Errorf("keyID: %w", err)
	}
	sum := sha256.Sum256(der)
	return hex.EncodeToString(sum[:8]), nil
}

func parsePrivateKeyPEM(s string) (*rsa.PrivateKey, error) {
	block, err := decodePEM(s)
	if err != nil {
		return nil, err
	}
	switch block.Type {
	case "RSA PRIVATE KEY":
		return x509.ParsePKCS1PrivateKey(block.Bytes)
	case "PRIVATE KEY":
		key, err := x509.ParsePKCS8PrivateKey(block.Bytes)
		if err != nil {
			return nil, err
		}
		rsaKey, ok := key.(*rsa.PrivateKey)
		if !ok {
			return nil, errors.New("PKCS8 key is not RSA")
		}
		return rsaKey, nil
	default:
		return nil, fmt.Errorf("unsupported PEM block %q", block.Type)
	}
}

func parsePublicKeyPEM(s string) (*rsa.PublicKey, error) {
	block, err := decodePEM(s)
	if err != nil {
		return nil, err
	}
	switch block.Type {
	case "RSA PUBLIC KEY":
		return x509.ParsePKCS1PublicKey(block.Bytes)
	case "PUBLIC KEY":
		key, err := x509.ParsePKIXPublicKey(block.Bytes)
		if err != nil {
			return nil, err
		}
		rsaKey, ok := key.(*rsa.PublicKey)
		if !ok {
			return nil, errors.New("public key is not RSA")
		}
		return rsaKey, nil
	default:
		return nil, fmt.Errorf("unsupported PEM block %q", block.Type)
	}
}

// decodePEM accepts raw PEM or base64-encoded PEM (for single-line env vars).
func decodePEM(s string) (*pem.Block, error) {
	s = strings.TrimSpace(s)
	if !strings.Contains(s, "-----BEGIN") {
		decoded, err := base64.StdEncoding.DecodeString(s)
		if err != nil {
			return nil, fmt.Errorf("decodePEM: not PEM and not base64: %w", err)
		}
		s = string(decoded)
	}
	block, _ := pem.Decode([]byte(s))
	if block == nil {
		return nil, errors.New("decodePEM: no PEM block found")
	}
	return block, nil
}
