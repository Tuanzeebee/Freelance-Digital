// Package handler is billing-service's HTTP layer: request parsing and responses only.
package handler

import (
	"errors"
	"log"
	"strconv"
	"time"

	"github.com/gofiber/fiber/v2"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"

	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/usecase"
)

// vnTime is the day boundary of the ledger's date filter: people pick calendar days in Vietnam
// (UTC+7, no daylight saving), whatever zone the server runs in.
var vnTime = time.FixedZone("ICT", 7*3600)

// Handler serves billing-service's routes.
type Handler struct {
	accounts *usecase.AccountUsecase
	rails    []string // payment rails this deployment accepts ("vietqr", "stripe")
	Subs     *usecase.SubscriptionUsecase
	Credits  *usecase.CreditUsecase
	Quotes   *usecase.QuoteUsecase // MCP quotes (ADR-060); nil leaves the routes off
	Admin    *usecase.AdminUsecase // Prova Admin writes; nil leaves only the mismatch queue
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
	me.Get("/stats", h.stats)
	me.Get("/ai/quote", h.aiQuote)
	me.Post("/ai/generations", h.aiGenerate)
	me.Get("/ai/generations/:id", h.aiGeneration)
	if h.Quotes != nil {
		h.registerQuotes(me)
	}
	h.registerAdmin(me.Group("/admin", requireAdmin))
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

// stats: ?from&to (RFC3339, [from, to)) &all=true &limit=1..500 — plan money (vietqr only) and
// credits used, for the role dashboards (ADR-061).
func (h *Handler) stats(c *fiber.Ctx) error {
	ident, _ := goauth.IdentityFromContext(c)
	r, err := usecase.ParseStatsRange(c.Query("from"), c.Query("to"), c.Query("all"), c.Query("limit"), time.Now())
	if err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", err.Error())
	}
	s, err := h.accounts.Stats(c.Context(), ident.AccountID, r)
	if err != nil {
		return internal(c, "stats", err)
	}
	return OK(c, s)
}

func (h *Handler) creditTransactions(c *fiber.Ctx) error {
	ident, _ := goauth.IdentityFromContext(c)
	return paged(c, "credit transactions", func(q entity.PageQuery) ([]entity.CreditTx, int, error) {
		return h.accounts.CreditHistory(c.Context(), ident.AccountID, q)
	})
}

// paged serves one numbered page of a list:
// ?page=1&size=20&from=YYYY-MM-DD&to=YYYY-MM-DD&order=desc|asc, both days inclusive Vietnam
// calendar days. It answers {items, page, size, total}.
func paged[T any](c *fiber.Ctx, op string, list func(entity.PageQuery) ([]T, int, error)) error {
	q, ok := pageQuery(c)
	if !ok {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid page, size, from, to or order")
	}
	items, total, err := list(q)
	if errors.Is(err, usecase.ErrValidation) {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid page, size or date range")
	}
	if err != nil {
		return internal(c, op, err)
	}
	return OK(c, fiber.Map{"items": items, "page": q.Page, "size": q.Size, "total": total})
}

func pageQuery(c *fiber.Ctx) (entity.PageQuery, bool) {
	q := entity.PageQuery{Page: 1, Size: usecase.PageSize}
	num := func(key string, dst *int) bool {
		v := c.Query(key)
		if v == "" {
			return true
		}
		n, err := strconv.Atoi(v)
		*dst = n
		return err == nil
	}
	day := func(key string, next bool) (*time.Time, bool) {
		v := c.Query(key)
		if v == "" {
			return nil, true
		}
		d, err := time.ParseInLocation("2006-01-02", v, vnTime)
		if next {
			d = d.AddDate(0, 0, 1) // "to" includes its whole day
		}
		return &d, err == nil
	}
	var okFrom, okTo bool
	q.From, okFrom = day("from", false)
	q.To, okTo = day("to", true)
	switch c.Query("order", "desc") {
	case "desc":
	case "asc":
		q.Asc = true
	default:
		return q, false
	}
	return q, num("page", &q.Page) && num("size", &q.Size) && okFrom && okTo
}

// internal logs err (never request bodies) and answers 500.
func internal(c *fiber.Ctx, op string, err error) error {
	log.Printf("handler %s: %v", op, err)
	return Fail(c, fiber.StatusInternalServerError, "INTERNAL", "internal error")
}
