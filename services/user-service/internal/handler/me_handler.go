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
	tours      *usecase.TourUsecase
	terms      *usecase.TermsUsecase
	deletion   *usecase.AccountDeletionUsecase
}

// NewMeHandler constructs a MeHandler.
func NewMeHandler(accounts repository.AccountRepository, rbac *usecase.RBACUsecase, wallets repository.WalletRepository, onboarding *usecase.OnboardingUsecase, tours *usecase.TourUsecase, terms *usecase.TermsUsecase, deletion *usecase.AccountDeletionUsecase) *MeHandler {
	return &MeHandler{accounts: accounts, rbac: rbac, wallets: wallets, onboarding: onboarding, tours: tours, terms: terms, deletion: deletion}
}

// Register wires /me. requireAuth must be supplied so the route is JWT-guarded.
func (h *MeHandler) Register(r fiber.Router, requireAuth fiber.Handler, rl func(RouteLimit) fiber.Handler) {
	r.Get("/me", requireAuth, h.me)
	r.Put("/me/role", requireAuth, rl(RouteLimit{"me-role", 10, time.Hour}), h.selectRole)
	r.Put("/me/onboarding", requireAuth, rl(RouteLimit{"me-onboarding", 10, time.Hour}), h.completeOnboarding)
	r.Post("/me/deletion", requireAuth, rl(RouteLimit{"me-deletion", 5, time.Hour}), h.requestDeletion)
	r.Put("/me/terms", requireAuth, rl(RouteLimit{"me-terms", 20, time.Hour}), h.acceptTerms)
	r.Put("/me/tours/:id", requireAuth, rl(RouteLimit{"me-tours", 60, time.Hour}), h.markTourSeen)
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

// requestDeletion locks the account and schedules its purge (ADR-055).
func (h *MeHandler) requestDeletion(c *fiber.Ctx) error {
	id, ok := middleware.AccountIDFromContext(c)
	if !ok {
		return Fail(c, fiber.StatusUnauthorized, "UNAUTHENTICATED", "missing account context")
	}
	var body struct {
		Email string `json:"email"`
	}
	if err := c.BodyParser(&body); err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid JSON body")
	}
	purgeAt, err := h.deletion.Request(c.Context(), id, body.Email, middleware.JTIFromContext(c), middleware.TokenExpiryFromContext(c))
	switch {
	case errors.Is(err, usecase.ErrDeletionEmailMismatch):
		return Fail(c, fiber.StatusBadRequest, "DELETION_EMAIL_MISMATCH", "email does not match this account")
	case errors.Is(err, usecase.ErrDeletionStaffAccount):
		return Fail(c, fiber.StatusForbidden, "STAFF_ACCOUNT", "staff accounts cannot be deleted here")
	case errors.Is(err, usecase.ErrAccountNotFound):
		return Fail(c, fiber.StatusNotFound, "NOT_FOUND", "account not found")
	case err != nil:
		log.Printf("me.requestDeletion: %v", err)
		return Fail(c, fiber.StatusInternalServerError, "INTERNAL", "could not request deletion")
	}
	return Accepted(c, fiber.Map{"purge_at": purgeAt})
}

// acceptTerms records agreement to the current platform terms (ADR-055).
func (h *MeHandler) acceptTerms(c *fiber.Ctx) error {
	id, ok := middleware.AccountIDFromContext(c)
	if !ok {
		return Fail(c, fiber.StatusUnauthorized, "UNAUTHENTICATED", "missing account context")
	}
	var body struct {
		Version string `json:"version"`
	}
	if err := c.BodyParser(&body); err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid JSON body")
	}
	at, err := h.terms.Accept(c.Context(), id, body.Version)
	switch {
	case errors.Is(err, usecase.ErrTermsVersionInvalid):
		return Fail(c, fiber.StatusBadRequest, "TERMS_VERSION_INVALID", "terms version is not current")
	case err != nil:
		log.Printf("me.acceptTerms: %v", err)
		return Fail(c, fiber.StatusInternalServerError, "INTERNAL", "could not save acceptance")
	}
	return OK(c, fiber.Map{"terms_accepted_version": body.Version, "terms_accepted_at": at})
}

// markTourSeen records that the account finished or skipped a product tour
// (ADR-052). Idempotent: repeating it keeps one entry.
func (h *MeHandler) markTourSeen(c *fiber.Ctx) error {
	id, ok := middleware.AccountIDFromContext(c)
	if !ok {
		return Fail(c, fiber.StatusUnauthorized, "UNAUTHENTICATED", "missing account context")
	}
	seen, err := h.tours.MarkSeen(c.Context(), id, c.Params("id"))
	switch {
	case errors.Is(err, usecase.ErrUnknownTour):
		return Fail(c, fiber.StatusBadRequest, "UNKNOWN_TOUR", "tour id is not known")
	case err != nil:
		log.Printf("me.markTourSeen: %v", err)
		return Fail(c, fiber.StatusInternalServerError, "INTERNAL", "could not save tour")
	}
	return OK(c, fiber.Map{"tours_seen": seen})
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
