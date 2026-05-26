package middleware

import (
	"errors"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/usecase"
)

// ResourceOwnerExtractor resolves the UUID of the resource being accessed by
// the current request. Implementations are typically tiny — they read a path
// param or query and may return uuid.Nil to indicate "no owner / public".
type ResourceOwnerExtractor func(c *fiber.Ctx) (uuid.UUID, error)

// ResourceFromParam returns an extractor that pulls an account UUID from a
// path parameter. This covers the common "OWN" pattern where the URL itself
// carries the owner identifier, e.g. /accounts/:accountID/...
func ResourceFromParam(param string) ResourceOwnerExtractor {
	return func(c *fiber.Ctx) (uuid.UUID, error) {
		v := c.Params(param)
		if v == "" {
			return uuid.Nil, nil
		}
		return uuid.Parse(v)
	}
}

// SelfOwner is a convenience extractor that treats the caller as the resource
// owner — equivalent to a no-op OWN check (always passes the scope layer for
// the authenticated account).
var SelfOwner ResourceOwnerExtractor = func(c *fiber.Ctx) (uuid.UUID, error) {
	id, _ := AccountIDFromContext(c)
	return id, nil
}

// RequirePermissionOptions wires the dependencies the RBAC middleware needs.
type RequirePermissionOptions struct {
	RBAC    *usecase.RBACUsecase
	Audit   *usecase.AuditWriter
	Owner   ResourceOwnerExtractor // optional; if nil the OWN-scope check is skipped
	Action  string                 // audit action label, e.g. "ASSET_CREATE"
}

// RequirePermission returns a Fiber middleware that enforces the three-layer
// permission check described in the architecture doc:
//
//  1. DB role -> permission edge.
//  2. accounts.on_chain_banned / accounts.is_banned.
//  3. scope OWN vs ALL (only when Owner extractor is provided).
//
// On allow it falls through to the next handler; on deny it short-circuits
// with 403 and emits an UNAUTHORIZED audit log entry. Either way a SUCCESS
// audit entry is queued after the handler finishes (status reflects the
// outcome via c.Response().StatusCode()).
func RequirePermission(permissionCode string, opts RequirePermissionOptions) fiber.Handler {
	return func(c *fiber.Ctx) error {
		accountID, ok := AccountIDFromContext(c)
		if !ok {
			emitAudit(opts.Audit, c, uuid.Nil, opts.Action, permissionCode, entity.AuditStatusUnauthorized, "no auth context")
			return forbidden(c, "missing auth context")
		}

		ownerID := uuid.Nil
		if opts.Owner != nil {
			id, err := opts.Owner(c)
			if err != nil {
				emitAudit(opts.Audit, c, accountID, opts.Action, permissionCode, entity.AuditStatusFailed, "bad resource id: "+err.Error())
				return badRequest(c, "invalid resource identifier")
			}
			ownerID = id
		}

		decision, err := opts.RBAC.CheckPermission(c.Context(), accountID, permissionCode, ownerID)
		switch {
		case errors.Is(err, usecase.ErrScopeViolation):
			emitAudit(opts.Audit, c, accountID, opts.Action, permissionCode, entity.AuditStatusUnauthorized, decision.Reason)
			return forbidden(c, "OWN scope: cannot access another account's resource")
		case errors.Is(err, usecase.ErrPermissionNotFound):
			emitAudit(opts.Audit, c, accountID, opts.Action, permissionCode, entity.AuditStatusFailed, "unknown permission")
			return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{
				"success": false,
				"error":   fiber.Map{"code": "UNKNOWN_PERMISSION", "message": permissionCode},
			})
		case errors.Is(err, usecase.ErrAccountNotFound):
			emitAudit(opts.Audit, c, accountID, opts.Action, permissionCode, entity.AuditStatusUnauthorized, "account not found")
			return forbidden(c, "account not found")
		case err != nil:
			emitAudit(opts.Audit, c, accountID, opts.Action, permissionCode, entity.AuditStatusFailed, err.Error())
			return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{
				"success": false,
				"error":   fiber.Map{"code": "INTERNAL", "message": err.Error()},
			})
		}
		if !decision.Allowed {
			emitAudit(opts.Audit, c, accountID, opts.Action, permissionCode, entity.AuditStatusUnauthorized, decision.Reason)
			return forbidden(c, decision.Reason)
		}

		// Allow. Run the chain, then audit the outcome.
		err = c.Next()
		status := entity.AuditStatusSuccess
		if c.Response().StatusCode() >= 400 {
			status = entity.AuditStatusFailed
		}
		emitAudit(opts.Audit, c, accountID, opts.Action, permissionCode, status, "")
		return err
	}
}

func emitAudit(w *usecase.AuditWriter, c *fiber.Ctx, accountID uuid.UUID, action, permissionCode, status, errMsg string) {
	if w == nil {
		return
	}
	if action == "" {
		action = permissionCode
	}
	var acctPtr *uuid.UUID
	if accountID != uuid.Nil {
		v := accountID
		acctPtr = &v
	}
	w.Enqueue(entity.AuditLog{
		AccountID:    acctPtr,
		IPAddress:    c.IP(),
		UserAgent:    string(c.Request().Header.UserAgent()),
		Action:       action,
		ResourceType: "permission",
		ResourceID:   permissionCode,
		Status:       status,
		ErrorMessage: errMsg,
	})
}

func forbidden(c *fiber.Ctx, msg string) error {
	return c.Status(fiber.StatusForbidden).JSON(fiber.Map{
		"success": false,
		"error":   fiber.Map{"code": "FORBIDDEN", "message": msg},
	})
}

func badRequest(c *fiber.Ctx, msg string) error {
	return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{
		"success": false,
		"error":   fiber.Map{"code": "BAD_REQUEST", "message": msg},
	})
}
