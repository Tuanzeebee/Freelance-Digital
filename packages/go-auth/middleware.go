package goauth

import (
	"strings"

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
	// X-User-Roles on the (proxied) request — the api-gateway pattern.
	// Downstream services may trust these ONLY when the gateway is the sole
	// ingress; otherwise they should verify the Authorization header themselves.
	ForwardHeaders bool
}

// Middleware returns a Fiber handler that rejects requests without a valid
// user-service access token (401, platform envelope) and stashes the claims
// on c.Locals for downstream handlers.
func Middleware(v *Verifier, opts ...MiddlewareOptions) fiber.Handler {
	var opt MiddlewareOptions
	if len(opts) > 0 {
		opt = opts[0]
	}
	return func(c *fiber.Ctx) error {
		raw := bearerToken(c)
		if raw == "" {
			return unauthorized(c, "missing bearer token")
		}
		claims, err := v.Verify(c.Context(), raw)
		if err != nil {
			// Never echo parse errors verbatim — they can leak token contents.
			return unauthorized(c, "invalid or expired token")
		}
		c.Locals(LocalClaims, claims)
		c.Locals(LocalAccountID, claims.AccountID)
		c.Locals(LocalRoles, claims.Roles)
		c.Locals(LocalPermissions, claims.Permissions)
		if opt.ForwardHeaders {
			c.Request().Header.Set("X-User-ID", claims.AccountID.String())
			c.Request().Header.Set("X-Username", claims.Username)
			if len(claims.Roles) > 0 {
				c.Request().Header.Set("X-User-Roles", strings.Join(claims.Roles, ","))
			}
		}
		return c.Next()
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
