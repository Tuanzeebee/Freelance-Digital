package middleware

import (
	"strings"

	"github.com/gofiber/fiber/v2"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/usecase"
)

// JWT returns a Fiber middleware that requires a valid Bearer token. On
// success it stashes the claims onto c.Locals; on failure it short-circuits
// the request with 401.
func JWT(tokens *usecase.TokenService) fiber.Handler {
	return func(c *fiber.Ctx) error {
		raw := extractBearer(c)
		if raw == "" {
			return unauthorized(c, "missing Authorization bearer token")
		}
		claims, err := tokens.ParseAccessToken(raw)
		if err != nil {
			return unauthorized(c, "invalid token: "+err.Error())
		}
		c.Locals(ctxKeyAccountID, claims.AccountID)
		c.Locals(ctxKeyUsername, claims.Username)
		c.Locals(ctxKeyRoles, claims.Roles)
		c.Locals(ctxKeyPermissions, claims.Permissions)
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
