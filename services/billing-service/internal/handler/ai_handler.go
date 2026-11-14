package handler

import (
	"errors"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"

	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/repository"
	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/usecase"
)

func (h *Handler) aiQuote(c *fiber.Ctx) error {
	ident, _ := goauth.IdentityFromContext(c)
	chars := c.QueryInt("chars", -1)
	if chars < 0 {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "chars must be a non-negative number")
	}
	cost, balance, err := h.Credits.Quote(c.Context(), ident.AccountID, c.Query("action"), chars)
	if err != nil {
		return failCredit(c, "ai quote", err)
	}
	return OK(c, fiber.Map{"cost": cost, "balance": balance})
}

type generateBody struct {
	Action       string `json:"action"`
	Input        string `json:"input"`
	Lang         string `json:"lang"`
	ExpectedCost int    `json:"expected_cost"`
}

func (h *Handler) aiGenerate(c *fiber.Ctx) error {
	ident, _ := goauth.IdentityFromContext(c)
	var b generateBody
	if err := c.BodyParser(&b); err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid JSON body")
	}
	g, err := h.Credits.Generate(c.Context(), ident.AccountID, usecase.GenerateInput{Action: b.Action, Input: b.Input,
		Lang: b.Lang, ExpectedCost: b.ExpectedCost, IdempotencyKey: c.Get("Idempotency-Key")})
	if err != nil {
		return failCredit(c, "ai generate", err)
	}
	return Accepted(c, fiber.Map{"generation_id": g.ID, "status": g.Status, "cost": g.Cost})
}

func (h *Handler) aiGeneration(c *fiber.Ctx) error {
	ident, _ := goauth.IdentityFromContext(c)
	id, err := uuid.Parse(c.Params("id"))
	if err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid generation id")
	}
	g, err := h.Credits.Generation(c.Context(), ident.AccountID, id)
	if err != nil {
		return failCredit(c, "ai generation", err)
	}
	return OK(c, g)
}

// failCredit maps credit-flow errors onto the API's status codes. Cost and balance ride along so
// the confirm dialog can show them again.
func failCredit(c *fiber.Ctx, op string, err error) error {
	var ce *usecase.CreditError
	errors.As(err, &ce)
	switch {
	case errors.Is(err, usecase.ErrValidation):
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "action, input, expected_cost and Idempotency-Key are required")
	case errors.Is(err, usecase.ErrActionDisabled):
		return Fail(c, fiber.StatusBadRequest, "ACTION_UNAVAILABLE", "this AI action is not available")
	case errors.Is(err, usecase.ErrInputEmpty):
		return Fail(c, fiber.StatusBadRequest, "INPUT_EMPTY", "write something first")
	case errors.Is(err, usecase.ErrInputTooLong):
		return Fail(c, fiber.StatusBadRequest, "INPUT_TOO_LONG", "the text is too long")
	case errors.Is(err, usecase.ErrCostChanged):
		return FailWithDetails(c, fiber.StatusConflict, "COST_CHANGED", "the price changed, confirm again",
			fiber.Map{"cost": ce.Cost, "balance": ce.Balance})
	case errors.Is(err, usecase.ErrIdempotencyConflict):
		return Fail(c, fiber.StatusConflict, "IDEMPOTENCY_CONFLICT", "this key was used for another request")
	case errors.Is(err, usecase.ErrInsufficientCredits):
		return FailWithDetails(c, fiber.StatusPaymentRequired, "INSUFFICIENT_CREDITS", "not enough credits",
			fiber.Map{"cost": ce.Cost, "balance": ce.Balance})
	case errors.Is(err, repository.ErrNotFound):
		return Fail(c, fiber.StatusNotFound, "NOT_FOUND", "not found")
	}
	return internal(c, op, err)
}
