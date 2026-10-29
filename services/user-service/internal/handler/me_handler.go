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
	accounts   repository.AccountRepository
	rbac       *usecase.RBACUsecase
	wallets    repository.WalletRepository
	onboarding *usecase.OnboardingUsecase
}

// NewMeHandler constructs a MeHandler.
func NewMeHandler(accounts repository.AccountRepository, rbac *usecase.RBACUsecase, wallets repository.WalletRepository, onboarding *usecase.OnboardingUsecase) *MeHandler {
	return &MeHandler{accounts: accounts, rbac: rbac, wallets: wallets, onboarding: onboarding}
}

// Register wires /me. requireAuth must be supplied so the route is JWT-guarded.
func (h *MeHandler) Register(r fiber.Router, requireAuth fiber.Handler, rl func(RouteLimit) fiber.Handler) {
	r.Get("/me", requireAuth, h.me)
	r.Put("/me/role", requireAuth, rl(RouteLimit{"me-role", 10, time.Hour}), h.selectRole)
	r.Put("/me/onboarding", requireAuth, rl(RouteLimit{"me-onboarding", 10, time.Hour}), h.completeOnboarding)
}

// completeOnboarding stores the first-sign-in survey once and sets the
// persona from it. The access token carries roles: the client refreshes it after.
func (h *MeHandler) completeOnboarding(c *fiber.Ctx) error {
	id, ok := middleware.AccountIDFromContext(c)
	if !ok {
		return Fail(c, fiber.StatusUnauthorized, "UNAUTHENTICATED", "missing account context")
	}
	var body struct {
		Persona     string   `json:"persona"`
		Source      string   `json:"source"`
		Domains     []string `json:"domains"`
		PrimaryGoal string   `json:"primary_goal"`
	}
	if err := c.BodyParser(&body); err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid JSON body")
	}
	at, err := h.onboarding.Complete(c.Context(), id, usecase.OnboardingInput{
		Persona: body.Persona, Source: body.Source, Domains: body.Domains, PrimaryGoal: body.PrimaryGoal,
	})
	switch {
	case errors.Is(err, usecase.ErrInvalidOnboarding):
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "persona, source, domains (1-12) or primary_goal is not valid")
	case errors.Is(err, usecase.ErrOnboardingDone):
		return Fail(c, fiber.StatusConflict, "ONBOARDING_ALREADY_DONE", "onboarding was already completed")
	case err != nil:
		log.Printf("me.completeOnboarding: %v", err)
		return Fail(c, fiber.StatusInternalServerError, "INTERNAL", "could not save onboarding")
	}
	roles, err := h.rbac.AccountRoles(c.Context(), id)
	if err != nil {
		return Fail(c, fiber.StatusInternalServerError, "INTERNAL", "could not load roles")
	}
	return OK(c, fiber.Map{"onboarding_completed_at": at, "roles": roles})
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
