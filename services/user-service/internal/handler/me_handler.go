package handler

import (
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
func (h *MeHandler) Register(r fiber.Router, requireAuth fiber.Handler) {
	r.Get("/me", requireAuth, h.me)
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
