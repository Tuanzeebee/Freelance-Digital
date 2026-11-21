// Package oauthsrv is Prova's OAuth 2.1 authorization server for MCP clients (ADR-060).
// The protocol endpoints come from zitadel/oidc's op package; this package supplies the
// storage, client resolution (DCR + Client ID Metadata Documents) and Prova's rules.
package oauthsrv

import (
	"errors"
	"fmt"
	"net"
	"net/url"
	"slices"
	"strings"
	"time"
	"unicode"

	"github.com/zitadel/oidc/v3/pkg/oidc"
	"github.com/zitadel/oidc/v3/pkg/op"
	"golang.org/x/text/unicode/norm"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
)

// The four Prova scopes (spec §6.2). Nothing else is ever granted.
const (
	ScopeSearch       = "search"
	ScopeCredits      = "credits"
	ScopeAIGenerate   = "ai.generate"
	ScopeDraftsCreate = "drafts.create"
)

// Scopes lists the Prova scopes in display order.
var Scopes = []string{ScopeSearch, ScopeCredits, ScopeAIGenerate, ScopeDraftsCreate}

// IsProvaScope reports whether s is one of the four Prova scopes.
func IsProvaScope(s string) bool { return slices.Contains(Scopes, s) }

// MaxRedirectURIs caps the redirect URIs of one client.
const MaxRedirectURIs = 5

// ErrInvalidClientMetadata is returned for a registration or metadata document that breaks a rule.
var ErrInvalidClientMetadata = errors.New("invalid client metadata")

// Client adapts a stored client to op.Client. Every client is public (no secret), uses
// PKCE and gets JWT access tokens. ApplicationTypeNative lets op accept https redirect
// URIs exactly and loopback ones on any port (RFC 8252 §7.3).
type Client struct {
	c          *entity.OAuthClient
	webBaseURL string
}

// NewClient wraps a stored client.
func NewClient(c *entity.OAuthClient, webBaseURL string) *Client {
	return &Client{c: c, webBaseURL: strings.TrimRight(webBaseURL, "/")}
}

// Entity returns the stored client.
func (c *Client) Entity() *entity.OAuthClient { return c.c }

func (c *Client) GetID() string                       { return c.c.ClientID }
func (c *Client) RedirectURIs() []string              { return c.c.RedirectURIs }
func (c *Client) PostLogoutRedirectURIs() []string    { return nil }
func (c *Client) ApplicationType() op.ApplicationType { return op.ApplicationTypeNative }
func (c *Client) AuthMethod() oidc.AuthMethod         { return oidc.AuthMethodNone }
func (c *Client) ResponseTypes() []oidc.ResponseType {
	return []oidc.ResponseType{oidc.ResponseTypeCode}
}
func (c *Client) GrantTypes() []oidc.GrantType {
	return []oidc.GrantType{oidc.GrantTypeCode, oidc.GrantTypeRefreshToken}
}
func (c *Client) LoginURL(id string) string {
	return c.webBaseURL + "/connect/authorize?id=" + url.QueryEscape(id)
}
func (c *Client) AccessTokenType() op.AccessTokenType { return op.AccessTokenTypeJWT }
func (c *Client) IDTokenLifetime() time.Duration      { return 0 }
func (c *Client) DevMode() bool                       { return false }
func (c *Client) RestrictAdditionalIdTokenScopes() func([]string) []string {
	return func(s []string) []string { return s }
}
func (c *Client) RestrictAdditionalAccessTokenScopes() func([]string) []string {
	return func(s []string) []string { return s }
}
func (c *Client) IsScopeAllowed(scope string) bool     { return IsProvaScope(scope) }
func (c *Client) IDTokenUserinfoClaimsAssertion() bool { return false }
func (c *Client) ClockSkew() time.Duration             { return 0 }

// ValidateRedirectURI accepts an https URL with a host, or a loopback http URL
// (127.0.0.1, [::1], localhost) on any port. No fragment, userinfo, wildcard or custom scheme.
func ValidateRedirectURI(raw string) error {
	if raw == "" || len(raw) > 2000 || strings.ContainsAny(raw, "* \t\r\n") {
		return fmt.Errorf("redirect_uri %q: %w", raw, ErrInvalidClientMetadata)
	}
	u, err := url.Parse(raw)
	if err != nil || u.Fragment != "" || strings.Contains(raw, "#") || u.User != nil || u.Host == "" || u.Opaque != "" {
		return fmt.Errorf("redirect_uri %q: %w", raw, ErrInvalidClientMetadata)
	}
	switch u.Scheme {
	case "https":
		return nil
	case "http":
		if isLoopbackHost(u.Hostname()) {
			return nil
		}
	}
	return fmt.Errorf("redirect_uri %q: %w", raw, ErrInvalidClientMetadata)
}

func isLoopbackHost(h string) bool {
	if h == "localhost" {
		return true
	}
	ip := net.ParseIP(h)
	return ip != nil && ip.IsLoopback()
}

func validateRedirectURIs(uris []string) error {
	if len(uris) == 0 || len(uris) > MaxRedirectURIs {
		return fmt.Errorf("redirect_uris: 1-%d required: %w", MaxRedirectURIs, ErrInvalidClientMetadata)
	}
	for _, u := range uris {
		if err := ValidateRedirectURI(u); err != nil {
			return err
		}
	}
	return nil
}

// CleanClientName normalises a client name to NFC, drops control characters and
// enforces 1-100 characters. It is only ever rendered as text.
func CleanClientName(raw string) (string, error) {
	s := strings.Map(func(r rune) rune {
		if unicode.IsControl(r) || r == '​' || r == '‮' || r == '‭' {
			return -1
		}
		return r
	}, norm.NFC.String(raw))
	s = strings.Join(strings.Fields(s), " ")
	if n := len([]rune(s)); n == 0 || n > 100 {
		return "", fmt.Errorf("client_name: 1-100 characters: %w", ErrInvalidClientMetadata)
	}
	return s, nil
}

// validateAuthMethod allows only public clients.
func validateAuthMethod(m string) error {
	if m != "" && m != string(oidc.AuthMethodNone) {
		return fmt.Errorf("token_endpoint_auth_method %q: only none: %w", m, ErrInvalidClientMetadata)
	}
	return nil
}

func validateGrantTypes(g []string) error {
	for _, t := range g {
		if t != string(oidc.GrantTypeCode) && t != string(oidc.GrantTypeRefreshToken) {
			return fmt.Errorf("grant_types %q: %w", t, ErrInvalidClientMetadata)
		}
	}
	return nil
}

func validateResponseTypes(r []string) error {
	for _, t := range r {
		if t != string(oidc.ResponseTypeCode) {
			return fmt.Errorf("response_types %q: %w", t, ErrInvalidClientMetadata)
		}
	}
	return nil
}
