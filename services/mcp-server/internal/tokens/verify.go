// Package tokens checks MCP access tokens offline so /mcp can answer 401 with the resource
// metadata pointer and start the client's OAuth flow. The gateway checks every API call again.
package tokens

import (
	"context"
	"fmt"
	"net/http"
	"strings"

	"github.com/modelcontextprotocol/go-sdk/auth"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"
)

// Audience of MCP access tokens.
const Audience = "prova-mcp"

// Checker verifies a raw token.
type Checker interface {
	Verify(ctx context.Context, raw string) (*goauth.AccessClaims, error)
}

// Verifier adapts a goauth verifier to the go-sdk bearer middleware. UserID is the account,
// so the SDK refuses a session reused by another account.
func Verifier(v Checker) auth.TokenVerifier {
	return func(ctx context.Context, raw string, _ *http.Request) (*auth.TokenInfo, error) {
		c, err := v.Verify(ctx, raw)
		if err != nil {
			return nil, fmt.Errorf("tokens.Verifier: %w", auth.ErrInvalidToken)
		}
		info := &auth.TokenInfo{Scopes: strings.Fields(c.Scope), UserID: c.AccountID.String(),
			Extra: map[string]any{"client_id": c.ClientID}}
		if c.ExpiresAt != nil {
			info.Expiration = c.ExpiresAt.Time
		}
		return info, nil
	}
}

// New builds the offline verifier: same JWKS as web tokens, MCP issuer and audience.
func New(jwksURL, issuer string) Checker {
	return goauth.NewVerifier(goauth.Config{JWKSURL: jwksURL, Issuer: strings.TrimRight(issuer, "/"), Audience: Audience})
}
