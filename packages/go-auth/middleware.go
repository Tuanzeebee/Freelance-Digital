package goauth

import (
	"strconv"
	"strings"
	"time"

	"github.com/gofiber/fiber/v2"
)

// Locals keys under which Middleware stashes the verified claims.
const (
	LocalClaims      = "goauth.claims"
	LocalAccountID   = "goauth.account_id"
	LocalRoles       = "goauth.roles"
	LocalPermissions = "goauth.permissions"
)

// MiddlewareOptions tweaks Middleware behaviour.
type MiddlewareOptions struct {
	// ForwardHeaders makes the middleware set X-User-ID / X-Username /
	// X-User-Roles / X-User-Wallet on the (proxied) request — the api-gateway
	// pattern. Pair it with Signer so downstream services can verify the
	// headers instead of blindly trusting the network (D6).
	ForwardHeaders bool
	// Signer adds X-Internal-Timestamp + X-Internal-Signature over the
	// forwarded identity headers (requires ForwardHeaders).
	Signer *HeaderSigner
	// Optional lets requests without a bearer token through as guests
	// (public endpoints behind the same route). A present-but-invalid token
	// is still rejected.
	Optional bool
	// Now overrides the signing clock (tests).
	Now func() time.Time
}

// Middleware returns a Fiber handler that rejects requests without a valid
// user-service access token (401, platform envelope) and stashes the claims
// on c.Locals for downstream handlers.
func Middleware(v *Verifier, opts ...MiddlewareOptions) fiber.Handler {
	var opt MiddlewareOptions
	if len(opts) > 0 {
		opt = opts[0]
	}
	if opt.Now == nil {
		opt.Now = time.Now
	}
	return func(c *fiber.Ctx) error {
		raw := bearerToken(c)
		if raw == "" {
			if opt.Optional {
				return c.Next() // guest — StripIdentityHeaders keeps headers clean
			}
			return unauthorized(c, "missing bearer token")
		}
		claims, err := v.Verify(c.Context(), raw)
		if err != nil {
			// Never echo parse errors verbatim — they can leak token contents.
			return unauthorized(c, "invalid or expired token")
		}
		ForwardIdentity(c, claims, opt)
		return c.Next()
	}
}

// ForwardIdentity stashes verified claims on c.Locals and, with ForwardHeaders, sets the
// HMAC-signed X-User-* headers for the upstream service. Middleware uses it; so does the
// gateway's MCP token guard (ADR-060), so both paths forward identity the same way.
func ForwardIdentity(c *fiber.Ctx, claims *AccessClaims, opt MiddlewareOptions) {
	if opt.Now == nil {
		opt.Now = time.Now
	}
	c.Locals(LocalClaims, claims)
	c.Locals(LocalAccountID, claims.AccountID)
	c.Locals(LocalRoles, claims.Roles)
	c.Locals(LocalPermissions, claims.Permissions)
	if opt.ForwardHeaders {
		id := claims.AccountID.String()
		rolesCSV := strings.Join(claims.Roles, ",")
		c.Request().Header.Set(HeaderUserID, id)
		c.Request().Header.Set(HeaderUsername, claims.Username)
		if rolesCSV != "" {
			c.Request().Header.Set(HeaderUserRoles, rolesCSV)
		}
		if claims.Wallet != "" {
			c.Request().Header.Set(HeaderUserWallet, claims.Wallet)
		}
		if opt.Signer != nil {
			ts := opt.Now()
			c.Request().Header.Set(HeaderInternalTimestamp, strconv.FormatInt(ts.Unix(), 10))
			c.Request().Header.Set(HeaderInternalSignature,
				opt.Signer.Sign(id, claims.Username, rolesCSV, claims.Wallet, ts))
			if len(claims.AMR) > 0 { // step-up checks downstream (e.g. payout accounts)
				amr := strings.Join(claims.AMR, ",")
				c.Request().Header.Set(HeaderUserAMR, amr)
				c.Request().Header.Set(HeaderUserAMRSignature, opt.Signer.SignAMR(id, amr, ts))
			}
			if claims.ClientID != "" { // MCP tokens only (ADR-060)
				c.Request().Header.Set(HeaderUserClient, claims.ClientID)
				c.Request().Header.Set(HeaderUserClientSignature, opt.Signer.SignClient(id, claims.ClientID, ts))
			}
		}
	}
}

// ClaimsFromContext returns the verified claims stashed by Middleware.
func ClaimsFromContext(c *fiber.Ctx) (*AccessClaims, bool) {
	claims, ok := c.Locals(LocalClaims).(*AccessClaims)
	return claims, ok
}

func bearerToken(c *fiber.Ctx) string {
	h := c.Get(fiber.HeaderAuthorization)
	if !strings.HasPrefix(h, "Bearer ") {
		return ""
	}
	return strings.TrimSpace(h[len("Bearer "):])
}

func unauthorized(c *fiber.Ctx, msg string) error {
	return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{
		"success": false,
		"data":    nil,
		"error":   fiber.Map{"code": "UNAUTHORIZED", "message": msg},
	})
}
