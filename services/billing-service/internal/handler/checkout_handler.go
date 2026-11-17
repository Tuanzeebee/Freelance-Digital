package handler

import (
	"errors"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"

	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/repository"
	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/usecase"
)

type checkoutBody struct {
	Plan         string `json:"plan"`
	Kind         string `json:"kind"`
	Rail         string `json:"rail"`
	BuyerName    string `json:"buyer_name"`
	BuyerTaxCode string `json:"buyer_tax_code"`
	BuyerAddress string `json:"buyer_address"`
}

func (h *Handler) checkout(c *fiber.Ctx) error {
	ident, _ := goauth.IdentityFromContext(c)
	var b checkoutBody
	if err := c.BodyParser(&b); err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid JSON body")
	}
	res, err := h.Subs.Checkout(c.Context(), ident.AccountID, usecase.CheckoutInput{Plan: b.Plan, Kind: b.Kind,
		Rail: b.Rail, IdempotencyKey: c.Get("Idempotency-Key"), BuyerName: b.BuyerName, BuyerTaxCode: b.BuyerTaxCode,
		BuyerAddress: b.BuyerAddress})
	if err != nil {
		return failSub(c, "checkout", err)
	}
	return Created(c, res)
}

func (h *Handler) invoices(c *fiber.Ctx) error {
	ident, _ := goauth.IdentityFromContext(c)
	return paged(c, "invoices", func(q entity.PageQuery) ([]entity.Invoice, int, error) {
		return h.Subs.Invoices(c.Context(), ident.AccountID, q)
	})
}

func (h *Handler) invoice(c *fiber.Ctx) error {
	ident, _ := goauth.IdentityFromContext(c)
	id, err := uuid.Parse(c.Params("id"))
	if err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid invoice id")
	}
	inv, err := h.Subs.Invoice(c.Context(), ident.AccountID, id)
	if err != nil {
		return failSub(c, "invoice", err)
	}
	return OK(c, inv)
}

func (h *Handler) refreshInvoice(c *fiber.Ctx) error {
	ident, _ := goauth.IdentityFromContext(c)
	id, err := uuid.Parse(c.Params("id"))
	if err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid invoice id")
	}
	res, err := h.Subs.Refresh(c.Context(), ident.AccountID, id)
	if err != nil {
		return failSub(c, "refresh invoice", err)
	}
	return Created(c, res)
}

// failSub maps subscription-flow errors onto the API's status codes.
func failSub(c *fiber.Ctx, op string, err error) error {
	switch {
	case errors.Is(err, usecase.ErrValidation):
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", err.Error())
	case errors.Is(err, usecase.ErrRailUnavailable):
		return Fail(c, fiber.StatusBadRequest, "RAIL_UNAVAILABLE", "this payment method is not available")
	case errors.Is(err, usecase.ErrKindNotAllowed):
		return Fail(c, fiber.StatusConflict, "KIND_NOT_ALLOWED", "this purchase does not match your current plan")
	case errors.Is(err, usecase.ErrProvider):
		return Fail(c, fiber.StatusBadGateway, "PROVIDER_ERROR", "the payment provider refused the request")
	case errors.Is(err, usecase.ErrNoLivePlan):
		return Fail(c, fiber.StatusConflict, "NO_LIVE_PLAN", "you have no active plan")
	case errors.Is(err, usecase.ErrInvoiceNotExpired):
		return Fail(c, fiber.StatusConflict, "INVOICE_NOT_EXPIRED", "this invoice can still be paid")
	case errors.Is(err, repository.ErrNotFound):
		return Fail(c, fiber.StatusNotFound, "NOT_FOUND", "not found")
	}
	return internal(c, op, err)
}
