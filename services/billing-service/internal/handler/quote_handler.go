package handler

import (
	"errors"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"

	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/usecase"
)

// previewRunes is how much of the quoted text the confirm page shows.
const previewRunes = 600

// registerQuotes attaches the MCP quote flow (ADR-060). The gateway decides which token kind may
// reach each route; confirm and cancel also refuse an MCP identity here.
func (h *Handler) registerQuotes(me fiber.Router) {
	me.Post("/ai/quotes", h.createQuote)
	me.Get("/ai/quotes/:id", h.getQuote)
	me.Post("/ai/quotes/:id/confirm", webOnly, h.confirmQuote)
	me.Post("/ai/quotes/:id/cancel", webOnly, h.cancelQuote)
	me.Post("/ai/quotes/:id/confirm-elicited", h.confirmElicited)
	me.Post("/ai/quotes/:id/run", h.runQuote)
}

// webOnly refuses an MCP client's identity: a human confirms on Prova Web, never the model.
func webOnly(c *fiber.Ctx) error {
	if ident, _ := goauth.IdentityFromContext(c); ident.ClientID != "" {
		return Fail(c, fiber.StatusForbidden, "WEB_ONLY", "confirm this on Prova")
	}
	return c.Next()
}

type quoteBody struct {
	Action string `json:"action"`
	Input  string `json:"input"`
	Lang   string `json:"lang"`
}

func quoteView(q *entity.Quote, balance int) fiber.Map {
	preview := []rune(q.Input)
	if len(preview) > previewRunes {
		preview = append(preview[:previewRunes], '…')
	}
	return fiber.Map{"quote_id": q.ID, "action": q.Action, "lang": q.Lang, "cost": q.Cost, "balance": balance,
		"client_id": q.ClientID, "status": q.Status, "confirm_channel": q.ConfirmChannel, "created_at": q.CreatedAt,
		"expires_at": q.ExpiresAt, "confirmed_at": q.ConfirmedAt, "generation_id": q.GenerationID,
		"input_chars": len([]rune(q.Input)), "preview": string(preview)}
}

func (h *Handler) createQuote(c *fiber.Ctx) error {
	ident, _ := goauth.IdentityFromContext(c)
	var b quoteBody
	if err := c.BodyParser(&b); err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid JSON body")
	}
	q, balance, err := h.Quotes.Create(c.Context(), ident.AccountID, usecase.QuoteInput{Action: b.Action, Input: b.Input,
		Lang: b.Lang, ClientID: ident.ClientID})
	if err != nil {
		return failQuote(c, "create quote", err)
	}
	return Created(c, quoteView(q, balance))
}

func quoteID(c *fiber.Ctx) (uuid.UUID, bool) {
	id, err := uuid.Parse(c.Params("id"))
	return id, err == nil
}

func (h *Handler) getQuote(c *fiber.Ctx) error {
	ident, _ := goauth.IdentityFromContext(c)
	id, ok := quoteID(c)
	if !ok {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid quote id")
	}
	q, balance, err := h.Quotes.Get(c.Context(), ident.AccountID, id)
	if err != nil {
		return failQuote(c, "get quote", err)
	}
	return OK(c, quoteView(q, balance))
}

func (h *Handler) confirmQuote(c *fiber.Ctx) error {
	ident, _ := goauth.IdentityFromContext(c)
	id, ok := quoteID(c)
	if !ok {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid quote id")
	}
	q, err := h.Quotes.ConfirmWeb(c.Context(), ident.AccountID, id)
	if err != nil {
		return failQuote(c, "confirm quote", err)
	}
	return OK(c, fiber.Map{"quote_id": q.ID, "status": q.Status})
}

func (h *Handler) confirmElicited(c *fiber.Ctx) error {
	ident, _ := goauth.IdentityFromContext(c)
	id, ok := quoteID(c)
	if !ok {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid quote id")
	}
	q, err := h.Quotes.ConfirmElicited(c.Context(), ident.AccountID, id, c.Get(goauth.HeaderMCPConfirmation))
	if err != nil {
		return failQuote(c, "confirm elicited quote", err)
	}
	return OK(c, fiber.Map{"quote_id": q.ID, "status": q.Status})
}

func (h *Handler) cancelQuote(c *fiber.Ctx) error {
	ident, _ := goauth.IdentityFromContext(c)
	id, ok := quoteID(c)
	if !ok {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid quote id")
	}
	if err := h.Quotes.Cancel(c.Context(), ident.AccountID, id); err != nil {
		return failQuote(c, "cancel quote", err)
	}
	return OK(c, fiber.Map{"quote_id": id, "status": entity.QuoteCancelled})
}

func (h *Handler) runQuote(c *fiber.Ctx) error {
	ident, _ := goauth.IdentityFromContext(c)
	id, ok := quoteID(c)
	if !ok {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid quote id")
	}
	g, err := h.Quotes.Run(c.Context(), ident.AccountID, id)
	if err != nil {
		return failQuote(c, "run quote", err)
	}
	return Accepted(c, fiber.Map{"generation_id": g.ID, "status": g.Status, "cost": g.Cost})
}

func failQuote(c *fiber.Ctx, op string, err error) error {
	var qe *usecase.QuoteError
	switch {
	case errors.Is(err, usecase.ErrActionNotAllowed):
		return Fail(c, fiber.StatusBadRequest, "ACTION_UNAVAILABLE", "this AI action is not available over MCP")
	case errors.Is(err, usecase.ErrBadConfirmation):
		return Fail(c, fiber.StatusForbidden, "CONFIRMATION_REQUIRED", "the user has not confirmed this cost")
	case errors.As(err, &qe) && errors.Is(err, usecase.ErrQuoteNotConfirmable):
		return FailWithDetails(c, fiber.StatusConflict, "QUOTE_NOT_OPEN", "this quote is no longer waiting", fiber.Map{"status": qe.Status})
	case errors.As(err, &qe) && errors.Is(err, usecase.ErrQuoteNotRunnable):
		return FailWithDetails(c, fiber.StatusConflict, "QUOTE_NOT_CONFIRMED", "the user has not confirmed this quote, or it expired", fiber.Map{"status": qe.Status})
	}
	return failCredit(c, op, err)
}
