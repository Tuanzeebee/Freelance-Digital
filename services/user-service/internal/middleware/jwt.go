package middleware

import (
	"context"
	"strings"
	"time"

	"github.com/gofiber/fiber/v2"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/token"
)

// TokenParser validates an access token and returns its claims.
// *token.Service satisfies it.
type TokenParser interface {
	ParseAccessToken(raw string) (*token.AccessClaims, error)
}

// DenylistChecker reports whether a jti was revoked by logout.
// *usecase.AuthUsecase satisfies it. May be nil to skip the check.
type DenylistChecker interface {
	IsTokenDenied(ctx context.Context, jti string) bool
}

// JWT returns a Fiber middleware that requires a valid RS256 Bearer token and
// rejects denylisted (logged-out) tokens. On success it stashes the claims
// onto c.Locals; on failure it short-circuits with 401.
func JWT(tokens TokenParser, denylist DenylistChecker) fiber.Handler {
	return func(c *fiber.Ctx) error {
		raw := extractBearer(c)
		if raw == "" {
			return unauthorized(c, "missing Authorization bearer token")
		}
		claims, err := tokens.ParseAccessToken(raw)
		if err != nil {
			return unauthorized(c, "invalid token")
		}
		if denylist != nil && claims.ID != "" && denylist.IsTokenDenied(c.Context(), claims.ID) {
			return unauthorized(c, "token revoked")
		}
		c.Locals(ctxKeyAccountID, claims.AccountID)
		c.Locals(ctxKeyUsername, claims.Username)
		c.Locals(ctxKeyRoles, claims.Roles)
		c.Locals(ctxKeyPermissions, claims.Permissions)
		c.Locals(ctxKeyJTI, claims.ID)
		if claims.ExpiresAt != nil {
			c.Locals(ctxKeyTokenExpiry, claims.ExpiresAt.Time)
		} else {
			c.Locals(ctxKeyTokenExpiry, time.Time{})
		}
		return c.Next()
	}
}

func extractBearer(c *fiber.Ctx) string {
	h := c.Get(fiber.HeaderAuthorization)
	if h == "" {
		return ""
	}
	const prefix = "Bearer "
	if !strings.HasPrefix(h, prefix) {
		return ""
	}
	return strings.TrimSpace(h[len(prefix):])
}

func unauthorized(c *fiber.Ctx, msg string) error {
	return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{
		"success": false,
		"error":   fiber.Map{"code": "UNAUTHORIZED", "message": msg},
	})
}
