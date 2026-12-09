package handler

import (
	"errors"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/middleware"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/usecase"
)

// RBACHandler exposes role / permission management endpoints. All routes
// here must be guarded by middleware.RequirePermission upstream.
type RBACHandler struct {
	uc *usecase.RBACUsecase
}

// NewRBACHandler constructs an RBACHandler.
func NewRBACHandler(uc *usecase.RBACUsecase) *RBACHandler {
	return &RBACHandler{uc: uc}
}

// Register wires admin RBAC routes under /admin/rbac. The caller passes the
// middleware stack (JWT + admin permission check) to apply to every route in
// the group.
func (h *RBACHandler) Register(r fiber.Router, guards ...fiber.Handler) {
	g := r.Group("/admin/rbac", guards...)
	g.Get("/roles", h.listRoles)
	g.Get("/permissions", h.listPermissions)
	g.Get("/accounts/:accountID/roles", h.accountRoles)
	g.Get("/accounts/:accountID/permissions", h.accountPermissions)
	g.Post("/accounts/:accountID/roles/:roleCode", h.assignRole)
	g.Delete("/accounts/:accountID/roles/:roleCode", h.revokeRole)
}

func (h *RBACHandler) listRoles(c *fiber.Ctx) error {
	out, err := h.uc.ListRoles(c.Context())
	if err != nil {
		return Fail(c, fiber.StatusInternalServerError, "INTERNAL", err.Error())
	}
	return OK(c, out)
}

func (h *RBACHandler) listPermissions(c *fiber.Ctx) error {
	out, err := h.uc.ListPermissions(c.Context())
	if err != nil {
		return Fail(c, fiber.StatusInternalServerError, "INTERNAL", err.Error())
	}
	return OK(c, out)
}

func (h *RBACHandler) accountRoles(c *fiber.Ctx) error {
	id, err := uuid.Parse(c.Params("accountID"))
	if err != nil {
		return Fail(c, fiber.StatusBadRequest, "INVALID_ID", "accountID must be a UUID")
	}
	out, err := h.uc.AccountRoles(c.Context(), id)
	if err != nil {
		return Fail(c, fiber.StatusInternalServerError, "INTERNAL", err.Error())
	}
	return OK(c, out)
}

func (h *RBACHandler) accountPermissions(c *fiber.Ctx) error {
	id, err := uuid.Parse(c.Params("accountID"))
	if err != nil {
		return Fail(c, fiber.StatusBadRequest, "INVALID_ID", "accountID must be a UUID")
	}
	out, err := h.uc.AccountPermissions(c.Context(), id)
	if err != nil {
		return Fail(c, fiber.StatusInternalServerError, "INTERNAL", err.Error())
	}
	return OK(c, out)
}

func (h *RBACHandler) assignRole(c *fiber.Ctx) error {
	id, err := uuid.Parse(c.Params("accountID"))
	if err != nil {
		return Fail(c, fiber.StatusBadRequest, "INVALID_ID", "accountID must be a UUID")
	}
	role := c.Params("roleCode")
	var assignedBy *uuid.UUID
	if caller, ok := middleware.AccountIDFromContext(c); ok {
		assignedBy = &caller
	}
	if err := h.uc.AssignRole(c.Context(), id, role, assignedBy); err != nil {
		return mapRBACError(c, err)
	}
	return OK(c, fiber.Map{"account_id": id, "role": role, "assigned": true})
}

func (h *RBACHandler) revokeRole(c *fiber.Ctx) error {
	id, err := uuid.Parse(c.Params("accountID"))
	if err != nil {
		return Fail(c, fiber.StatusBadRequest, "INVALID_ID", "accountID must be a UUID")
	}
	role := c.Params("roleCode")
	var by *uuid.UUID
	if caller, ok := middleware.AccountIDFromContext(c); ok {
		by = &caller
	}
	if err := h.uc.RevokeRole(c.Context(), id, role, by); err != nil {
		return mapRBACError(c, err)
	}
	return OK(c, fiber.Map{"account_id": id, "role": role, "revoked": true})
}

func mapRBACError(c *fiber.Ctx, err error) error {
	switch {
	case errors.Is(err, usecase.ErrStaffRoleForbidden):
		return Fail(c, fiber.StatusForbidden, "STAFF_ROLE_FORBIDDEN", err.Error())
	case errors.Is(err, usecase.ErrRoleNotFound):
		return Fail(c, fiber.StatusNotFound, "ROLE_NOT_FOUND", err.Error())
	case errors.Is(err, usecase.ErrPermissionNotFound):
		return Fail(c, fiber.StatusNotFound, "PERMISSION_NOT_FOUND", err.Error())
	case errors.Is(err, usecase.ErrAccountNotFound):
		return Fail(c, fiber.StatusNotFound, "ACCOUNT_NOT_FOUND", err.Error())
	default:
		return Fail(c, fiber.StatusInternalServerError, "INTERNAL", err.Error())
	}
}
