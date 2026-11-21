package oauthsrv

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"strings"

	"github.com/zitadel/oidc/v3/pkg/op"
)

// ProviderConfig configures the authorization server.
type ProviderConfig struct {
	Issuer      string   // e.g. https://provaspace.app (env OAUTH_ISSUER)
	ResourceURL string   // e.g. https://provaspace.app/mcp (env MCP_RESOURCE_URL)
	CryptoKey   [32]byte // encrypts authorization codes (env OAUTH_CODE_KEY)
}

// Endpoint paths, all under the issuer.
const (
	PathAuthorize = "/oauth/authorize"
	PathToken     = "/oauth/token"
	PathRevoke    = "/oauth/revoke"
	PathRegister  = "/oauth/register"
	PathCallback  = PathAuthorize + "/callback"
)

// Provider is the http.Handler for /oauth/* and the discovery documents.
type Provider struct {
	cfg  ProviderConfig
	op   *op.Provider
	disc []byte
}

// NewProvider builds the zitadel/oidc provider with Prova's endpoints and wraps it with the
// RFC 8707 resource check and an RFC 8414 discovery document.
func NewProvider(cfg ProviderConfig, st *Storage) (*Provider, error) {
	cfg.Issuer = strings.TrimRight(cfg.Issuer, "/")
	opts := []op.Option{
		op.WithCustomEndpoints(op.NewEndpoint(PathAuthorize), op.NewEndpoint(PathToken), op.NewEndpoint("/oauth/userinfo"),
			op.NewEndpoint(PathRevoke), op.NewEndpoint("/oauth/end_session"), op.NewEndpoint("/oauth/keys")),
		op.WithCustomIntrospectionEndpoint(op.NewEndpoint("/oauth/introspect")),
	}
	if strings.HasPrefix(cfg.Issuer, "http://") {
		opts = append(opts, op.WithAllowInsecure()) // local dev only; production issuer is https
	}
	p, err := op.NewProvider(&op.Config{
		CryptoKey:             cfg.CryptoKey,
		CodeMethodS256:        true,
		GrantTypeRefreshToken: true,
		SupportedScopes:       Scopes,
	}, st, op.StaticIssuer(cfg.Issuer), opts...)
	if err != nil {
		return nil, fmt.Errorf("oauthsrv.NewProvider: %w", err)
	}
	disc, err := json.Marshal(discovery(cfg.Issuer))
	if err != nil {
		return nil, fmt.Errorf("oauthsrv.NewProvider: %w", err)
	}
	return &Provider{cfg: cfg, op: p, disc: disc}, nil
}

// CallbackURL is where the consent page sends the browser after approval; op then
// redirects to the client with the code.
func (p *Provider) CallbackURL(authRequestID string) string {
	return p.cfg.Issuer + PathCallback + "?id=" + url.QueryEscape(authRequestID)
}

// discovery is the RFC 8414 metadata, served for both well-known names so OAuth-only and
// OIDC-style clients read the same, honest list (S256 only, public clients only).
func discovery(issuer string) map[string]any {
	return map[string]any{
		"issuer":                                     issuer,
		"authorization_endpoint":                     issuer + PathAuthorize,
		"token_endpoint":                             issuer + PathToken,
		"revocation_endpoint":                        issuer + PathRevoke,
		"registration_endpoint":                      issuer + PathRegister,
		"scopes_supported":                           Scopes,
		"response_types_supported":                   []string{"code"},
		"response_modes_supported":                   []string{"query"},
		"grant_types_supported":                      []string{"authorization_code", "refresh_token"},
		"code_challenge_methods_supported":           []string{"S256"},
		"token_endpoint_auth_methods_supported":      []string{"none"},
		"revocation_endpoint_auth_methods_supported": []string{"none"},
		"client_id_metadata_document_supported":      true,
	}
}

func (p *Provider) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	switch r.URL.Path {
	case "/.well-known/oauth-authorization-server", "/.well-known/openid-configuration":
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "public, max-age=3600")
		_, _ = w.Write(p.disc)
		return
	case PathAuthorize, PathToken:
		if err := r.ParseForm(); err != nil {
			oauthError(w, http.StatusBadRequest, "invalid_request", "malformed request")
			return
		}
		for _, res := range r.Form["resource"] {
			if strings.TrimRight(res, "/") != strings.TrimRight(p.cfg.ResourceURL, "/") {
				oauthError(w, http.StatusBadRequest, "invalid_target", "resource must be "+p.cfg.ResourceURL)
				return
			}
		}
	case "/oauth/userinfo", "/oauth/end_session", "/oauth/keys", "/oauth/introspect", "/oauth/device_authorization":
		http.NotFound(w, r) // not part of Prova's server
		return
	}
	p.op.ServeHTTP(w, r)
}

func oauthError(w http.ResponseWriter, status int, code, desc string) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(map[string]string{"error": code, "error_description": desc})
}
