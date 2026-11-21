package middleware

import (
	"encoding/base64"
	"encoding/json"
	"os"
	"slices"
	"strings"

	"github.com/gofiber/fiber/v2"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"
)

// MCPAudience is the audience of access tokens issued to MCP clients (ADR-060).
const MCPAudience = "prova-mcp"

// MCPGuard admits MCP access tokens (aud prova-mcp, issued by user-service's authorization
// server) on the routes the gateway allowlists, each for one scope. Every other route keeps
// the web verifier, whose audience is fdasmart-api, so an MCP token is refused there.
type MCPGuard struct {
	verify       func(c *fiber.Ctx, raw string) (*goauth.AccessClaims, error)
	signer       *goauth.HeaderSigner
	resourceMeta string
}

// NewMCPGuard builds the guard from the environment: JWKS_URL (same keys as web tokens),
// OAUTH_ISSUER (the MCP tokens' iss) and MCP_RESOURCE_METADATA_URL (sent in WWW-Authenticate).
func NewMCPGuard() *MCPGuard {
	jwks := os.Getenv("JWKS_URL")
	if jwks == "" {
		jwks = "http://user-service:8081/.well-known/jwks.json"
	}
	issuer := strings.TrimRight(envOr("OAUTH_ISSUER", "http://localhost:8080"), "/")
	v := goauth.NewVerifier(goauth.Config{JWKSURL: jwks, Issuer: issuer, Audience: MCPAudience})
	return newMCPGuard(func(c *fiber.Ctx, raw string) (*goauth.AccessClaims, error) { return v.Verify(c.Context(), raw) },
		goauth.NewHeaderSigner(internalSecret()),
		envOr("MCP_RESOURCE_METADATA_URL", issuer+"/.well-known/oauth-protected-resource/mcp"))
}

func newMCPGuard(verify func(*fiber.Ctx, string) (*goauth.AccessClaims, error), signer *goauth.HeaderSigner, meta string) *MCPGuard {
	return &MCPGuard{verify: verify, signer: signer, resourceMeta: meta}
}

func envOr(k, def string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return def
}

func bearer(c *fiber.Ctx) string {
	h := c.Get(fiber.HeaderAuthorization)
	if len(h) > 7 && strings.EqualFold(h[:7], "bearer ") {
		return strings.TrimSpace(h[7:])
	}
	return ""
}

func (g *MCPGuard) fail(c *fiber.Ctx, status int, challenge, code, msg string) error {
	c.Set(fiber.HeaderWWWAuthenticate, challenge)
	return c.Status(status).JSON(fiber.Map{"success": false, "data": nil,
		"error": fiber.Map{"code": code, "message": msg}})
}

// Require verifies an MCP token carrying scope and forwards the signed identity (with
// X-User-Client) exactly as the web middleware does.
func (g *MCPGuard) Require(scope string) fiber.Handler {
	return func(c *fiber.Ctx) error {
		raw := bearer(c)
		claims, err := g.verify(c, raw)
		if raw == "" || err != nil {
			return g.fail(c, fiber.StatusUnauthorized, `Bearer resource_metadata="`+g.resourceMeta+`"`,
				"UNAUTHORIZED", "a valid Prova MCP access token is required")
		}
		if !slices.Contains(strings.Fields(claims.Scope), scope) {
			return g.fail(c, fiber.StatusForbidden, `Bearer error="insufficient_scope", scope="`+scope+`", resource_metadata="`+g.resourceMeta+`"`,
				"INSUFFICIENT_SCOPE", "this connection was not given the "+scope+" permission")
		}
		goauth.ForwardIdentity(c, claims, goauth.MiddlewareOptions{ForwardHeaders: true, Signer: g.signer})
		return c.Next()
	}
}

// WebOr sends a token whose (unverified) aud names prova-mcp to Require(scope) and anything
// else to web. The aud peek only picks a verifier; each verifier checks everything itself.
func (g *MCPGuard) WebOr(web fiber.Handler, scope string) fiber.Handler {
	mcp := g.Require(scope)
	return func(c *fiber.Ctx) error {
		if audIncludes(bearer(c), MCPAudience) {
			return mcp(c)
		}
		return web(c)
	}
}

// audIncludes reads the aud claim of a JWT without verifying it.
func audIncludes(raw, want string) bool {
	parts := strings.Split(raw, ".")
	if len(parts) != 3 {
		return false
	}
	payload, err := base64.RawURLEncoding.DecodeString(parts[1])
	if err != nil {
		return false
	}
	var p struct {
		Aud json.RawMessage `json:"aud"`
	}
	if json.Unmarshal(payload, &p) != nil {
		return false
	}
	var one string
	if json.Unmarshal(p.Aud, &one) == nil {
		return one == want
	}
	var many []string
	return json.Unmarshal(p.Aud, &many) == nil && slices.Contains(many, want)
}
