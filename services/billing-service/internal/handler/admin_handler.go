package handler

import (
	"errors"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"

	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/usecase"
)

// registerAdmin attaches Prova Admin's billing routes; the group already requires ADMIN.
func (h *Handler) registerAdmin(admin fiber.Router) {
	admin.Get("/mismatches", h.mismatches)
	admin.Post("/mismatches/:id/resolve", h.resolveMismatch)
	if h.Admin == nil {
		return
	}
	admin.Get("/accounts/:id", h.adminAccount)
	admin.Post("/accounts/:id/grant", h.adminGrant)
	admin.Post("/accounts/:id/credits", h.adminCredits)
	admin.Post("/accounts/:id/renew-off", h.adminRenewOff)
	admin.Get("/plans", h.adminPlans)
	admin.Put("/plans/:code", requireSuperAdmin, h.adminUpdatePlan)
	admin.Put("/ai-actions/:code", requireSuperAdmin, h.adminUpdateAIAction)
}

// requireSuperAdmin lets only SUPER_ADMIN through: prices and plan benefits (spec A3).
func requireSuperAdmin(c *fiber.Ctx) error {
	ident, _ := goauth.IdentityFromContext(c)
	for _, r := range ident.Roles {
		if r == "SUPER_ADMIN" {
			return c.Next()
		}
	}
	return Fail(c, fiber.StatusForbidden, "FORBIDDEN", "super admin only")
}

// failAdmin maps the admin errors onto HTTP codes, then the shared subscription ones.
func failAdmin(c *fiber.Ctx, op string, err error) error {
	switch {
	case errors.Is(err, usecase.ErrSelf):
		return Fail(c, fiber.StatusBadRequest, "CANNOT_ACT_ON_SELF", "you cannot change your own account")
	case errors.Is(err, usecase.ErrStripeManaged):
		return Fail(c, fiber.StatusConflict, "STRIPE_MANAGED", "this plan is billed by Stripe")
	case errors.Is(err, usecase.ErrPlanConflict):
		return Fail(c, fiber.StatusConflict, "PLAN_CONFLICT", "the account has another live plan")
	case errors.Is(err, usecase.ErrInsufficientCredits):
		return Fail(c, fiber.StatusConflict, "INSUFFICIENT_CREDITS", "not enough spendable credits")
	}
	return failSub(c, op, err)
}

// target reads the :id account and the acting admin.
func target(c *fiber.Ctx) (admin, acct uuid.UUID, ok bool) {
	ident, _ := goauth.IdentityFromContext(c)
	id, err := uuid.Parse(c.Params("id"))
	return ident.AccountID, id, err == nil
}

func (h *Handler) adminAccount(c *fiber.Ctx) error {
	_, acct, ok := target(c)
	if !ok {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid account id")
	}
	me, err := h.Admin.Me(c.Context(), acct)
	if err != nil {
		return internal(c, "admin account", err)
	}
	return OK(c, me)
}

// adminWrite parses the body into b, runs fn on the :id account, then answers that account's state.
func adminWrite[B any](h *Handler, c *fiber.Ctx, op string, fn func(admin, acct uuid.UUID, b B) error) error {
	admin, acct, ok := target(c)
	if !ok {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid account id")
	}
	var b B
	if err := c.BodyParser(&b); err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid JSON body")
	}
	if err := fn(admin, acct, b); err != nil {
		return failAdmin(c, op, err)
	}
	me, err := h.Admin.Me(c.Context(), acct)
	if err != nil {
		return internal(c, op, err)
	}
	return OK(c, me)
}

func (h *Handler) adminGrant(c *fiber.Ctx) error {
	type body struct {
		Plan   string `json:"plan"`
		Days   int    `json:"days"`
		Reason string `json:"reason"`
	}
	return adminWrite(h, c, "admin grant", func(admin, acct uuid.UUID, b body) error {
		return h.Admin.Grant(c.Context(), admin, acct, b.Plan, b.Days, b.Reason)
	})
}

func (h *Handler) adminCredits(c *fiber.Ctx) error {
	type body struct {
		Amount int    `json:"amount"`
		Reason string `json:"reason"`
	}
	return adminWrite(h, c, "admin credits", func(admin, acct uuid.UUID, b body) error {
		return h.Admin.AdjustCredits(c.Context(), admin, acct, b.Amount, b.Reason)
	})
}

func (h *Handler) adminRenewOff(c *fiber.Ctx) error {
	type body struct {
		Reason string `json:"reason"`
	}
	return adminWrite(h, c, "admin renew off", func(admin, acct uuid.UUID, b body) error {
		return h.Admin.RenewOff(c.Context(), admin, acct, b.Reason)
	})
}

func (h *Handler) adminPlans(c *fiber.Ctx) error {
	p, err := h.Admin.Plans(c.Context())
	if err != nil {
		return internal(c, "admin plans", err)
	}
	return OK(c, p)
}

func (h *Handler) adminUpdatePlan(c *fiber.Ctx) error {
	ident, _ := goauth.IdentityFromContext(c)
	var b struct {
		usecase.PlanInput
		Reason string `json:"reason"`
	}
	if err := c.BodyParser(&b); err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid JSON body")
	}
	p, n, err := h.Admin.UpdatePlan(c.Context(), ident.AccountID, c.Params("code"), b.PlanInput, b.Reason)
	if err != nil {
		return failAdmin(c, "admin update plan", err)
	}
	return OK(c, fiber.Map{"plan": p, "republished": n})
}

func (h *Handler) adminUpdateAIAction(c *fiber.Ctx) error {
	ident, _ := goauth.IdentityFromContext(c)
	var b struct {
		usecase.AIActionInput
		Reason string `json:"reason"`
	}
	if err := c.BodyParser(&b); err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid JSON body")
	}
	if err := h.Admin.UpdateAIAction(c.Context(), ident.AccountID, c.Params("code"), b.AIActionInput, b.Reason); err != nil {
		return failAdmin(c, "admin update ai action", err)
	}
	return OK(c, fiber.Map{"updated": true})
}
