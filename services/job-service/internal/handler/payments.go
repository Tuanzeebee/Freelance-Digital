package handler

import (
	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/usecase"
)

// Milestone payment record (ADR-062 G6-G10): the client declares a payment, the freelancer confirms or
// contests it. Responses are the ContractView, whose deliveries block carries payment and rights.

func (h *Handler) registerPayments(api fiber.Router, requireIdentity, write fiber.Handler) {
	api.Post("/contracts/:id/milestones/:seq/payments", requireIdentity, write, h.declarePayment)
	api.Post("/contracts/:id/milestones/:seq/payments/confirm", requireIdentity, write, h.confirmPayment)
	api.Post("/contracts/:id/milestones/:seq/payments/:pid/contest", requireIdentity, write, h.contestPayment)
}

// declarePayment: POST {method, reference, paid_on, note} → 201.
func (h *Handler) declarePayment(c *fiber.Ctx) error {
	return withMilestone(c, func(v usecase.Viewer, id uuid.UUID, seq int) error {
		var req usecase.PaymentInput
		if !parsed(c, &req) {
			return nil
		}
		view, err := h.Contracts.DeclarePayment(c.Context(), v, id, seq, req)
		if err != nil {
			return fail(c, "declare payment", err)
		}
		return Created(c, view)
	})
}

// confirmPayment: POST {declaration_id?} → 201; without declaration_id the freelancer records a receipt.
func (h *Handler) confirmPayment(c *fiber.Ctx) error {
	return withMilestone(c, func(v usecase.Viewer, id uuid.UUID, seq int) error {
		var req struct {
			DeclarationID *uuid.UUID `json:"declaration_id"`
		}
		if !parsed(c, &req) {
			return nil
		}
		view, err := h.Contracts.ConfirmPayment(c.Context(), v, id, seq, req.DeclarationID)
		if err != nil {
			return fail(c, "confirm payment", err)
		}
		return Created(c, view)
	})
}

// contestPayment: POST {reason} → 201.
func (h *Handler) contestPayment(c *fiber.Ctx) error {
	return withMilestone(c, func(v usecase.Viewer, id uuid.UUID, seq int) error {
		pid, ok := paramID(c, "pid")
		if !ok {
			return Fail(c, fiber.StatusNotFound, "NOT_FOUND", "payment declaration not found")
		}
		var req struct {
			Reason string `json:"reason"`
		}
		if !parsed(c, &req) {
			return nil
		}
		view, err := h.Contracts.ContestPayment(c.Context(), v, id, seq, pid, req.Reason)
		if err != nil {
			return fail(c, "contest payment", err)
		}
		return Created(c, view)
	})
}
