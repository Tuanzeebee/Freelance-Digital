// Package oauth implements the Google OAuth 2.0 Authorization Code + PKCE
// flow (01_AUTH_WALLET.md §4, auth-4) with plain net/http — no extra SDK.
//
// The id_token's signature is NOT re-verified against Google's JWKS: it is
// received directly from Google's token endpoint over TLS, which OIDC Core
// §3.1.3.7 permits to treat as authenticated. Claims (iss, aud, exp) are
// still validated.
package oauth

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

const (
	googleAuthEndpoint  = "https://accounts.google.com/o/oauth2/v2/auth"
	googleTokenEndpoint = "https://oauth2.googleapis.com/token" // #nosec G101 -- endpoint URL, not a credential
)

// Identity is the verified result of an OAuth code exchange.
type Identity struct {
	Provider      string
	Sub           string // stable subject — the only trustworthy join key
	Email         string
	EmailVerified bool
	Name          string
}

// Provider exchanges authorization codes for verified identities. Faked in
// tests; implemented by GoogleProvider in production.
type Provider interface {
	// AuthURL builds the consent-screen redirect for the given CSRF state and
	// PKCE S256 challenge.
	AuthURL(state, codeChallenge string) string
	// Exchange redeems the code (with its PKCE verifier) and returns the
	// validated identity.
	Exchange(ctx context.Context, code, codeVerifier string) (*Identity, error)
	// Configured reports whether real credentials are present.
	Configured() bool
}

// GoogleProvider implements Provider against Google's endpoints.
type GoogleProvider struct {
	ClientID     string
	ClientSecret string
	RedirectURL  string
	HTTPClient   *http.Client
	Now          func() time.Time
	// TokenEndpoint is overridable for tests; defaults to Google's.
	TokenEndpoint string
}

// NewGoogleProvider constructs a GoogleProvider.
func NewGoogleProvider(clientID, clientSecret, redirectURL string) *GoogleProvider {
	return &GoogleProvider{
		ClientID:      clientID,
		ClientSecret:  clientSecret,
		RedirectURL:   redirectURL,
		HTTPClient:    &http.Client{Timeout: 10 * time.Second},
		Now:           func() time.Time { return time.Now().UTC() },
		TokenEndpoint: googleTokenEndpoint,
	}
}

// Configured reports whether client credentials were provided.
func (g *GoogleProvider) Configured() bool {
	return g.ClientID != "" && g.ClientSecret != ""
}

// AuthURL builds the Google consent URL (openid+email+profile scopes).
func (g *GoogleProvider) AuthURL(state, codeChallenge string) string {
	q := url.Values{
		"client_id":             {g.ClientID},
		"redirect_uri":          {g.RedirectURL},
		"response_type":         {"code"},
		"scope":                 {"openid email profile"},
		"state":                 {state},
		"code_challenge":        {codeChallenge},
		"code_challenge_method": {"S256"},
		"prompt":                {"select_account"},
	}
	return googleAuthEndpoint + "?" + q.Encode()
}

// googleIDClaims is the subset of Google's id_token payload we use.
// email_verified arrives as bool or string depending on tenant — accept both.
type googleIDClaims struct {
	Email         string `json:"email"`
	EmailVerified any    `json:"email_verified"`
	Name          string `json:"name"`
	jwt.RegisteredClaims
}

// Exchange redeems the authorization code and validates the id_token claims.
func (g *GoogleProvider) Exchange(ctx context.Context, code, codeVerifier string) (*Identity, error) {
	form := url.Values{
		"client_id":     {g.ClientID},
		"client_secret": {g.ClientSecret},
		"code":          {code},
		"code_verifier": {codeVerifier},
		"grant_type":    {"authorization_code"},
		"redirect_uri":  {g.RedirectURL},
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, g.TokenEndpoint,
		strings.NewReader(form.Encode()))
	if err != nil {
		return nil, fmt.Errorf("oauth.Exchange: %w", err)
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")

	resp, err := g.HTTPClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("oauth.Exchange: token endpoint: %w", err)
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return nil, fmt.Errorf("oauth.Exchange: read: %w", err)
	}
	if resp.StatusCode != http.StatusOK {
		// Never echo the body verbatim into client-facing errors upstream.
		return nil, fmt.Errorf("oauth.Exchange: token endpoint returned %d", resp.StatusCode)
	}
	var tokenResp struct {
		IDToken string `json:"id_token"`
	}
	if err := json.Unmarshal(body, &tokenResp); err != nil {
		return nil, fmt.Errorf("oauth.Exchange: decode: %w", err)
	}
	if tokenResp.IDToken == "" {
		return nil, errors.New("oauth.Exchange: no id_token in response")
	}
	return g.parseIDToken(tokenResp.IDToken)
}

// parseIDToken decodes the id_token and validates iss/aud/exp (signature is
// covered by the TLS channel to the token endpoint — see package comment).
func (g *GoogleProvider) parseIDToken(raw string) (*Identity, error) {
	claims := &googleIDClaims{}
	parser := jwt.NewParser()
	if _, _, err := parser.ParseUnverified(raw, claims); err != nil {
		return nil, fmt.Errorf("oauth.parseIDToken: %w", err)
	}
	iss := claims.Issuer
	if iss != "https://accounts.google.com" && iss != "accounts.google.com" {
		return nil, fmt.Errorf("oauth.parseIDToken: unexpected issuer %q", iss)
	}
	audOK := false
	for _, aud := range claims.Audience {
		if aud == g.ClientID {
			audOK = true
			break
		}
	}
	if !audOK {
		return nil, errors.New("oauth.parseIDToken: audience mismatch")
	}
	if claims.ExpiresAt == nil || g.Now().After(claims.ExpiresAt.Time) {
		return nil, errors.New("oauth.parseIDToken: id_token expired")
	}
	if claims.Subject == "" {
		return nil, errors.New("oauth.parseIDToken: missing sub")
	}
	return &Identity{
		Provider:      "google",
		Sub:           claims.Subject,
		Email:         strings.ToLower(strings.TrimSpace(claims.Email)),
		EmailVerified: truthy(claims.EmailVerified),
		Name:          claims.Name,
	}, nil
}

func truthy(v any) bool {
	switch t := v.(type) {
	case bool:
		return t
	case string:
		return strings.EqualFold(t, "true")
	default:
		return false
	}
}

// GeneratePKCE returns a fresh (state, verifier, S256 challenge) triple.
func GeneratePKCE() (state, verifier, challenge string, err error) {
	buf := make([]byte, 32)
	if _, err = rand.Read(buf); err != nil {
		return "", "", "", fmt.Errorf("oauth.GeneratePKCE: %w", err)
	}
	state = base64.RawURLEncoding.EncodeToString(buf)

	if _, err = rand.Read(buf); err != nil {
		return "", "", "", fmt.Errorf("oauth.GeneratePKCE: %w", err)
	}
	verifier = base64.RawURLEncoding.EncodeToString(buf) // 43 chars, RFC 7636 §4.1
	sum := sha256.Sum256([]byte(verifier))
	challenge = base64.RawURLEncoding.EncodeToString(sum[:])
	return state, verifier, challenge, nil
}
