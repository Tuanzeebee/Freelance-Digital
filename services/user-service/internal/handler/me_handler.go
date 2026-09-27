package handler

import (
	"errors"
	"log"
	"time"

	"github.com/gofiber/fiber/v2"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/middleware"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/repository"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/usecase"
)

// MeHandler exposes /me — current account profile + roles + permissions +
// linked wallets (spec §4).
type MeHandler struct {
	accounts repository.AccountRepository
	rbac     *usecase.RBACUsecase
	wallets  repository.WalletRepository
}

// NewMeHandler constructs a MeHandler.
func NewMeHandler(accounts repository.AccountRepository, rbac *usecase.RBACUsecase, wallets repository.WalletRepository) *MeHandler {
	return &MeHandler{accounts: accounts, rbac: rbac, wallets: wallets}
}

// Register wires /me. requireAuth must be supplied so the route is JWT-guarded.
func (h *MeHandler) Register(r fiber.Router, requireAuth fiber.Handler, rl func(RouteLimit) fiber.Handler) {
	r.Get("/me", requireAuth, h.me)
	r.Put("/me/role", requireAuth, rl(RouteLimit{"me-role", 10, time.Hour}), h.selectRole)
}

// selectRole lets a user pick their marketplace persona (CLIENT, FREELANCER
// or BOTH). The access token carries roles: the client refreshes it after.
func (h *MeHandler) selectRole(c *fiber.Ctx) error {
	id, ok := middleware.AccountIDFromContext(c)
	if !ok {
		return Fail(c, fiber.StatusUnauthorized, "UNAUTHENTICATED", "missing account context")
	}
	var body struct {
		Role string `json:"role"`
	}
	if err := c.BodyParser(&body); err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid JSON body")
	}
	switch err := h.rbac.SelectPersona(c.Context(), id, body.Role); {
	case errors.Is(err, usecase.ErrRoleNotSelectable):
		return Fail(c, fiber.StatusBadRequest, "ROLE_NOT_SELECTABLE", "role must be CLIENT, FREELANCER or BOTH")
	case errors.Is(err, usecase.ErrAccountNotFound):
		return Fail(c, fiber.StatusNotFound, "NOT_FOUND", "account not found")
	case err != nil:
		log.Printf("me.selectRole: %v", err)
		return Fail(c, fiber.StatusInternalServerError, "INTERNAL", "could not update role")
	}
	roles, err := h.rbac.AccountRoles(c.Context(), id)
	if err != nil {
		return Fail(c, fiber.StatusInternalServerError, "INTERNAL", "could not load roles")
	}
	return OK(c, fiber.Map{"roles": roles})
}

func (h *MeHandler) me(c *fiber.Ctx) error {
	id, ok := middleware.AccountIDFromContext(c)
	if !ok {
		return Fail(c, fiber.StatusUnauthorized, "UNAUTHENTICATED", "missing account context")
	}
	acct, err := h.accounts.GetByID(c.Context(), id)
	if err != nil {
		return Fail(c, fiber.StatusNotFound, "NOT_FOUND", err.Error())
	}
	roles, err := h.rbac.AccountRoles(c.Context(), id)
	if err != nil {
		return Fail(c, fiber.StatusInternalServerError, "INTERNAL", err.Error())
	}
	perms, err := h.rbac.AccountPermissions(c.Context(), id)
	if err != nil {
		return Fail(c, fiber.StatusInternalServerError, "INTERNAL", err.Error())
	}
	wallets, err := h.wallets.ListByAccount(c.Context(), id)
	if err != nil {
		return Fail(c, fiber.StatusInternalServerError, "INTERNAL", err.Error())
	}
	return OK(c, fiber.Map{
		"account":     acct,
		"roles":       roles,
		"permissions": perms,
		"wallets":     wallets,
	})
}
