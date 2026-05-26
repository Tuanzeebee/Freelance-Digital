package usecase

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
)

// AccessClaims is what we sign into the access JWT. It carries the bare
// minimum so middlewares on downstream services can route without hitting
// the user-service for every request — full DB-backed permission checks
// still happen on the resource owner.
type AccessClaims struct {
	AccountID   uuid.UUID `json:"account_id"`
	Username    string    `json:"username"`
	Roles       []string  `json:"roles"`
	Permissions []string  `json:"permissions"`
	jwt.RegisteredClaims
}

// TokenService issues + verifies access tokens and generates raw refresh
// token strings (whose hash is what gets persisted).
type TokenService struct {
	secret    []byte
	accessTTL time.Duration
}

// NewTokenService constructs a TokenService. The secret MUST be at least
// 32 bytes in production; the config layer enforces this.
func NewTokenService(secret string, accessTTL time.Duration) *TokenService {
	return &TokenService{secret: []byte(secret), accessTTL: accessTTL}
}

// IssueAccessToken signs a short-lived JWT for the given account.
func (s *TokenService) IssueAccessToken(accountID uuid.UUID, username string, roles, perms []string) (string, time.Time, error) {
	now := time.Now().UTC()
	expiry := now.Add(s.accessTTL)
	claims := AccessClaims{
		AccountID:   accountID,
		Username:    username,
		Roles:       roles,
		Permissions: perms,
		RegisteredClaims: jwt.RegisteredClaims{
			Subject:   accountID.String(),
			Issuer:    "freelance-digital/user-service",
			IssuedAt:  jwt.NewNumericDate(now),
			ExpiresAt: jwt.NewNumericDate(expiry),
			NotBefore: jwt.NewNumericDate(now),
			ID:        uuid.NewString(),
		},
	}
	tok := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
	signed, err := tok.SignedString(s.secret)
	if err != nil {
		return "", time.Time{}, fmt.Errorf("TokenService.IssueAccessToken: %w", err)
	}
	return signed, expiry, nil
}

// ParseAccessToken validates and returns claims, or an error on failure.
func (s *TokenService) ParseAccessToken(raw string) (*AccessClaims, error) {
	claims := &AccessClaims{}
	tok, err := jwt.ParseWithClaims(raw, claims, func(t *jwt.Token) (any, error) {
		if _, ok := t.Method.(*jwt.SigningMethodHMAC); !ok {
			return nil, fmt.Errorf("unexpected signing method: %v", t.Header["alg"])
		}
		return s.secret, nil
	})
	if err != nil {
		return nil, fmt.Errorf("TokenService.ParseAccessToken: %w", err)
	}
	if !tok.Valid {
		return nil, errors.New("TokenService.ParseAccessToken: token invalid")
	}
	return claims, nil
}

// GenerateRefreshToken returns (raw, sha256_hex) — raw is what the client
// stores, the hex hash is what we persist.
func GenerateRefreshToken() (raw string, hash string, err error) {
	buf := make([]byte, 48)
	if _, err = rand.Read(buf); err != nil {
		return "", "", fmt.Errorf("GenerateRefreshToken: %w", err)
	}
	raw = base64.RawURLEncoding.EncodeToString(buf)
	hash = HashRefreshToken(raw)
	return raw, hash, nil
}

// HashRefreshToken is the SHA-256 of the raw token (hex-encoded).
// Exposed so the auth usecase can hash an incoming refresh token before
// looking it up.
func HashRefreshToken(raw string) string {
	sum := sha256.Sum256([]byte(raw))
	return hex.EncodeToString(sum[:])
}
