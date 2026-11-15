package handler

import (
	"github.com/gofiber/fiber/v2"
)

// stripeWebhook is public: Stripe authenticates with the Stripe-Signature header, verified by
// stripe-go (HMAC over the raw body, at most 300 s old). A processing failure answers 500 so
// Stripe redelivers; every handler is idempotent on the event id.
func (h *Handler) stripeWebhook(c *fiber.Ctx) error {
	if h.Subs == nil || h.Subs.Stripe == nil {
		return Fail(c, fiber.StatusNotFound, "NOT_FOUND", "stripe is not enabled")
	}
	ev, err := h.Subs.Stripe.ParseWebhook(c.Body(), c.Get("Stripe-Signature"))
	if err != nil {
		return Fail(c, fiber.StatusBadRequest, "INVALID_SIGNATURE", "invalid or expired signature")
	}
	if err := h.Subs.HandleStripeEvent(c.Context(), ev); err != nil {
		return internal(c, "stripe webhook", err)
	}
	return OK(c, fiber.Map{"received": true})
}
