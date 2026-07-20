package middleware

import (
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
)

// Keys used to stash auth context on Fiber's per-request locals.
const (
	ctxKeyAccountID   = "rbac.account_id"
	ctxKeyUsername    = "rbac.username"
	ctxKeyRoles       = "rbac.roles"
	ctxKeyPermissions = "rbac.permissions"
	ctxKeyJTI         = "auth.jti"
	ctxKeyTokenExpiry = "auth.token_expiry" // #nosec G101 -- locals key name, not a credential
)

// AccountIDFromContext returns the account UUID for the current request, if
// the JWT middleware has run successfully.
func AccountIDFromContext(c *fiber.Ctx) (uuid.UUID, bool) {
	v, ok := c.Locals(ctxKeyAccountID).(uuid.UUID)
	return v, ok
}

// UsernameFromContext returns the cached username from the JWT claims.
func UsernameFromContext(c *fiber.Ctx) (string, bool) {
	v, ok := c.Locals(ctxKeyUsername).(string)
	return v, ok && v != ""
}

// RolesFromContext returns role codes carried in the JWT claims.
func RolesFromContext(c *fiber.Ctx) []string {
	if v, ok := c.Locals(ctxKeyRoles).([]string); ok {
		return v
	}
	return nil
}

// PermissionsFromContext returns the cached permission codes from the JWT
// claims. Note: these may be stale; the DB-backed check via RBACUsecase is
// authoritative.
func PermissionsFromContext(c *fiber.Ctx) []string {
	if v, ok := c.Locals(ctxKeyPermissions).([]string); ok {
		return v
	}
	return nil
}

// JTIFromContext returns the access token's jti — needed by logout to
// denylist the token for its remaining lifetime.
func JTIFromContext(c *fiber.Ctx) string {
	if v, ok := c.Locals(ctxKeyJTI).(string); ok {
		return v
	}
	return ""
}

// TokenExpiryFromContext returns the access token's expiry time.
func TokenExpiryFromContext(c *fiber.Ctx) time.Time {
	if v, ok := c.Locals(ctxKeyTokenExpiry).(time.Time); ok {
		return v
	}
	return time.Time{}
}
