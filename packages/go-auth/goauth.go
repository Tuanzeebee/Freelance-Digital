// Package goauth lets any Prova service verify user-service access tokens
// OFFLINE (01_AUTH_WALLET.md §1 rule 2, §13 DoD): it fetches the RS256 public
// keys from user-service's /.well-known/jwks.json, caches them by kid, and
// validates iss/aud/exp locally — no per-request call to user-service.
//
// Typical wiring (api-gateway or any Go service):
//
//	verifier := goauth.NewVerifier(goauth.Config{
//	    JWKSURL: "http://user-service:8081/.well-known/jwks.json",
//	})
//	app.Use("/api/v1/protected", goauth.Middleware(verifier))
package goauth

import (
	"context"
	"crypto/rsa"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math/big"
	"net/http"
	"sync"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
)

// AccessClaims mirrors user-service's token.AccessClaims — the shared contract
// every downstream service authorizes against.
type AccessClaims struct {
	AccountID    uuid.UUID `json:"account_id"`
	Username     string    `json:"username,omitempty"`
	Roles        []string  `json:"roles,omitempty"`
	Permissions  []string  `json:"permissions,omitempty"`
	TokenVersion int       `json:"tv"`
	AMR          []string  `json:"amr,omitempty"`
	Wallet       string    `json:"wallet,omitempty"`
	// Scope and ClientID are set only on MCP access tokens (aud prova-mcp, ADR-060).
	Scope    string `json:"scope,omitempty"`
	ClientID string `json:"client_id,omitempty"`
	jwt.RegisteredClaims
}

// Config for NewVerifier. Issuer/Audience default to user-service's values.
type Config struct {
	// JWKSURL is user-service's JWKS endpoint, e.g.
	// http://user-service:8081/.well-known/jwks.json
	JWKSURL  string
	Issuer   string // default "freelance-digital/user-service"
	Audience string // default "fdasmart-api"
	// RefreshInterval caps how often an unknown kid may trigger a JWKS
	// refetch (default 30s) so a flood of bad tokens can't hammer user-service.
	RefreshInterval time.Duration
	HTTPClient      *http.Client
}

// Verifier validates RS256 access tokens against a cached JWKS.
type Verifier struct {
	cfg Config

	mu        sync.RWMutex
	keys      map[string]*rsa.PublicKey
	lastFetch time.Time
}

// NewVerifier builds a Verifier. Keys are fetched lazily on first use, so
// construction never blocks startup even if user-service is still booting.
func NewVerifier(cfg Config) *Verifier {
	if cfg.Issuer == "" {
		cfg.Issuer = "freelance-digital/user-service"
	}
	if cfg.Audience == "" {
		cfg.Audience = "fdasmart-api"
	}
	if cfg.RefreshInterval <= 0 {
		cfg.RefreshInterval = 30 * time.Second
	}
	if cfg.HTTPClient == nil {
		cfg.HTTPClient = &http.Client{Timeout: 5 * time.Second}
	}
	return &Verifier{cfg: cfg, keys: map[string]*rsa.PublicKey{}}
}

// Verify parses and validates a raw access token: RS256 only, kid must be in
// the JWKS (refetching once if unknown), and iss/aud/exp must match.
func (v *Verifier) Verify(ctx context.Context, raw string) (*AccessClaims, error) {
	claims, err := v.parse(raw)
	if err == nil {
		return claims, nil
	}
	// Unknown kid can mean user-service rotated keys — refresh once and retry.
	if errors.Is(err, errUnknownKid) {
		if refreshErr := v.refresh(ctx); refreshErr != nil {
			return nil, fmt.Errorf("goauth.Verify: %w (jwks refresh: %v)", err, refreshErr)
		}
		return v.parse(raw)
	}
	return nil, err
}

var errUnknownKid = errors.New("unknown kid")

func (v *Verifier) parse(raw string) (*AccessClaims, error) {
	claims := &AccessClaims{}
	tok, err := jwt.ParseWithClaims(raw, claims, func(t *jwt.Token) (any, error) {
		if _, ok := t.Method.(*jwt.SigningMethodRSA); !ok {
			return nil, fmt.Errorf("unexpected signing method: %v", t.Header["alg"])
		}
		kid, _ := t.Header["kid"].(string)
		v.mu.RLock()
		pub, ok := v.keys[kid]
		v.mu.RUnlock()
		if !ok {
			return nil, fmt.Errorf("%w %q", errUnknownKid, kid)
		}
		return pub, nil
	},
		jwt.WithIssuer(v.cfg.Issuer),
		jwt.WithAudience(v.cfg.Audience),
		jwt.WithExpirationRequired(),
	)
	if err != nil {
		if errors.Is(err, errUnknownKid) {
			return nil, fmt.Errorf("goauth.parse: %w", errUnknownKid)
		}
		return nil, fmt.Errorf("goauth.parse: %w", err)
	}
	if !tok.Valid {
		return nil, errors.New("goauth.parse: token invalid")
	}
	return claims, nil
}

// refresh refetches the JWKS, rate-limited to one fetch per RefreshInterval.
func (v *Verifier) refresh(ctx context.Context) error {
	v.mu.Lock()
	defer v.mu.Unlock()
	if time.Since(v.lastFetch) < v.cfg.RefreshInterval && len(v.keys) > 0 {
		return nil // a recent fetch already ran; don't hammer user-service
	}
	keys, err := fetchJWKS(ctx, v.cfg.HTTPClient, v.cfg.JWKSURL)
	if err != nil {
		return err
	}
	v.keys = keys
	v.lastFetch = time.Now()
	return nil
}

type jwksDoc struct {
	Keys []struct {
		Kty string `json:"kty"`
		Kid string `json:"kid"`
		N   string `json:"n"`
		E   string `json:"e"`
	} `json:"keys"`
}

func fetchJWKS(ctx context.Context, client *http.Client, url string) (map[string]*rsa.PublicKey, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, fmt.Errorf("goauth.fetchJWKS: %w", err)
	}
	resp, err := client.Do(req)
	if err != nil {
		return nil, fmt.Errorf("goauth.fetchJWKS: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("goauth.fetchJWKS: status %d", resp.StatusCode)
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return nil, fmt.Errorf("goauth.fetchJWKS: read: %w", err)
	}
	var doc jwksDoc
	if err := json.Unmarshal(body, &doc); err != nil {
		return nil, fmt.Errorf("goauth.fetchJWKS: decode: %w", err)
	}
	keys := make(map[string]*rsa.PublicKey, len(doc.Keys))
	for _, k := range doc.Keys {
		if k.Kty != "RSA" || k.Kid == "" {
			continue
		}
		n, err := base64.RawURLEncoding.DecodeString(k.N)
		if err != nil {
			return nil, fmt.Errorf("goauth.fetchJWKS: kid %s modulus: %w", k.Kid, err)
		}
		e, err := base64.RawURLEncoding.DecodeString(k.E)
		if err != nil {
			return nil, fmt.Errorf("goauth.fetchJWKS: kid %s exponent: %w", k.Kid, err)
		}
		keys[k.Kid] = &rsa.PublicKey{
			N: new(big.Int).SetBytes(n),
			E: int(new(big.Int).SetBytes(e).Int64()),
		}
	}
	if len(keys) == 0 {
		return nil, errors.New("goauth.fetchJWKS: no usable RSA keys")
	}
	return keys, nil
}
