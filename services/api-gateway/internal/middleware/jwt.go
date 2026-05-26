package middleware

import (
	"errors"
	"fmt"
	"os"
	"strings"

	"github.com/gofiber/fiber/v2"
	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
)

// JWTClaims mirrors user-service's AccessClaims. We re-declare here instead of
// importing across module boundaries so the gateway stays its own go module.
type JWTClaims struct {
	AccountID   uuid.UUID `json:"account_id"`
	Username    string    `json:"username"`
	Roles       []string  `json:"roles"`
	Permissions []string  `json:"permissions"`
	jwt.RegisteredClaims
}

// JWT returns a Fiber middleware that verifies HS256 access tokens issued by
// user-service. It does NOT perform a DB-backed permission check — that is
// the responsibility of downstream services that own the protected resource.
//
// On success it forwards the claims to upstream services via X-User-* headers
// and stashes them on c.Locals for any gateway-local logic.
func JWT() fiber.Handler {
	secret := os.Getenv("JWT_SECRET")
	if secret == "" {
		secret = "dev-secret-do-not-use-in-prod-please-replace"
	}
	key := []byte(secret)
	return func(c *fiber.Ctx) error {
		raw := bearer(c)
		if raw == "" {
			return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{
				"success": false,
				"error":   fiber.Map{"code": "UNAUTHORIZED", "message": "missing bearer token"},
			})
		}
		claims := &JWTClaims{}
		tok, err := jwt.ParseWithClaims(raw, claims, func(t *jwt.Token) (any, error) {
			if _, ok := t.Method.(*jwt.SigningMethodHMAC); !ok {
				return nil, fmt.Errorf("unexpected alg: %v", t.Header["alg"])
			}
			return key, nil
		})
		if err != nil || !tok.Valid {
			msg := "invalid token"
			if err != nil {
				msg = err.Error()
			}
			return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{
				"success": false,
				"error":   fiber.Map{"code": "UNAUTHORIZED", "message": msg},
			})
		}
		// Forward claims to upstream services. They MAY trust X-User-ID only
		// when the gateway is the sole ingress; otherwise downstreams should
		// re-verify the Authorization header themselves.
		c.Request().Header.Set("X-User-ID", claims.AccountID.String())
		c.Request().Header.Set("X-Username", claims.Username)
		if len(claims.Roles) > 0 {
			c.Request().Header.Set("X-User-Roles", strings.Join(claims.Roles, ","))
		}
		c.Locals("account_id", claims.AccountID)
		c.Locals("roles", claims.Roles)
		c.Locals("permissions", claims.Permissions)
		return c.Next()
	}
}

func bearer(c *fiber.Ctx) string {
	h := c.Get(fiber.HeaderAuthorization)
	if !strings.HasPrefix(h, "Bearer ") {
		return ""
	}
	return strings.TrimSpace(h[len("Bearer "):])
}

// ErrUnauthenticated is exported for downstream callers needing a sentinel.
var ErrUnauthenticated = errors.New("unauthenticated")
