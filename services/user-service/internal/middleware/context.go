package middleware

import (
	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
)

// Keys used to stash auth context on Fiber's per-request locals.
const (
	ctxKeyAccountID   = "rbac.account_id"
	ctxKeyUsername    = "rbac.username"
	ctxKeyRoles       = "rbac.roles"
	ctxKeyPermissions = "rbac.permissions"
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
