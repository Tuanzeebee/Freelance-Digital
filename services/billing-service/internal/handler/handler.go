// Package handler is billing-service's HTTP layer: request parsing and responses only.
package handler

import (
	"log"
	"strconv"

	"github.com/gofiber/fiber/v2"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"

	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/usecase"
)

// Handler serves billing-service's routes.
type Handler struct {
	accounts *usecase.AccountUsecase
	rails    []string // payment rails this deployment accepts ("vietqr", "stripe")
	Subs     *usecase.SubscriptionUsecase
	Credits  *usecase.CreditUsecase
}

// New returns a Handler.
func New(accounts *usecase.AccountUsecase, rails []string) *Handler {
	if rails == nil {
		rails = []string{}
	}
	return &Handler{accounts: accounts, rails: rails}
}

// Register attaches routes under /api/v1, the path the gateway forwards unchanged (like every other
// service). requireIdentity is goauth.InternalAuth: the gateway's signed identity.
func (h *Handler) Register(app *fiber.App, requireIdentity fiber.Handler) {
	api := app.Group("/api/v1")
	api.Get("/billing/plans", h.plans)
	api.Post("/billing/webhook/stripe", h.stripeWebhook) // before the identity group: Stripe signs it
	me := api.Group("/billing", requireIdentity)
	me.Get("/me", h.me)
	me.Get("/credits/transactions", h.creditTransactions)
	me.Post("/checkout", h.checkout)
	me.Get("/invoices", h.invoices)
	me.Get("/invoices/:id", h.invoice)
	me.Post("/invoices/:id/refresh", h.refreshInvoice)
	me.Post("/subscription/renew", h.setRenew)
	me.Get("/history", h.history)
	me.Get("/ai/quote", h.aiQuote)
	me.Post("/ai/generations", h.aiGenerate)
	me.Get("/ai/generations/:id", h.aiGeneration)
	admin := me.Group("/admin", requireAdmin)
	admin.Get("/mismatches", h.mismatches)
	admin.Post("/mismatches/:id/resolve", h.resolveMismatch)
}

func (h *Handler) plans(c *fiber.Ctx) error {
	cat, err := h.accounts.Catalog(c.Context())
	if err != nil {
		return internal(c, "plans", err)
	}
	return OK(c, fiber.Map{"plans": cat.Plans, "ai_actions": cat.AIActions, "rails": h.rails})
}

func (h *Handler) me(c *fiber.Ctx) error {
	ident, _ := goauth.IdentityFromContext(c)
	me, err := h.accounts.Me(c.Context(), ident.AccountID)
	if err != nil {
		return internal(c, "me", err)
	}
	return OK(c, me)
}

func (h *Handler) creditTransactions(c *fiber.Ctx) error {
	ident, _ := goauth.IdentityFromContext(c)
	var before int64
	if v := c.Query("cursor"); v != "" {
		n, err := strconv.ParseInt(v, 10, 64)
		if err != nil || n <= 0 {
			return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid cursor")
		}
		before = n
	}
	items, next, err := h.accounts.CreditHistory(c.Context(), ident.AccountID, before)
	if err != nil {
		return internal(c, "credit transactions", err)
	}
	var cursor any // null on the last page
	if next > 0 {
		cursor = strconv.FormatInt(next, 10)
	}
	return OK(c, fiber.Map{"items": items, "next_cursor": cursor})
}

// internal logs err (never request bodies) and answers 500.
func internal(c *fiber.Ctx, op string, err error) error {
	log.Printf("handler %s: %v", op, err)
	return Fail(c, fiber.StatusInternalServerError, "INTERNAL", "internal error")
}
