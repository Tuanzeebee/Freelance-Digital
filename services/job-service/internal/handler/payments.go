package handler

import (
	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/usecase"
)

// Milestone payment record (ADR-062 G6-G10): the client declares a payment, the freelancer confirms or
// contests it. Responses are the ContractView, whose deliveries block carries payment and rights.

func (h *Handler) registerPayments(api fiber.Router, requireIdentity, read, write, upload fiber.Handler) {
	// G15-G16: transfer screenshots, the payee's QR image and where to be paid
	api.Post("/contracts/:id/payment-files", requireIdentity, upload, h.submitPaymentFile)
	api.Post("/contracts/:id/payment-files/:fid/complete", requireIdentity, upload, h.completePaymentFile)
	api.Get("/contracts/:id/payment-files/:fid/content", requireIdentity, read, h.paymentFileContent)
	api.Put("/contracts/:id/payee", requireIdentity, write, h.setPayee)
	api.Post("/contracts/:id/milestones/:seq/payments", requireIdentity, write, h.declarePayment)
	api.Post("/contracts/:id/milestones/:seq/payments/confirm", requireIdentity, write, h.confirmPayment)
	api.Post("/contracts/:id/milestones/:seq/payments/receipt", requireIdentity, write, h.recordReceipt)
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

// confirmPayment: POST {declaration_id} → 201; the freelancer agrees with the client's open declaration.
func (h *Handler) confirmPayment(c *fiber.Ctx) error {
	return withMilestone(c, func(v usecase.Viewer, id uuid.UUID, seq int) error {
		var req struct {
			DeclarationID *uuid.UUID `json:"declaration_id"`
		}
		if !parsed(c, &req) {
			return nil
		}
		if req.DeclarationID == nil {
			return FailWithDetails(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid input",
				fiber.Map{"fields": map[string]string{"declaration_id": "required"}})
		}
		view, err := h.Contracts.ConfirmPayment(c.Context(), v, id, seq, *req.DeclarationID)
		if err != nil {
			return fail(c, "confirm payment", err)
		}
		return Created(c, view)
	})
}

// recordReceipt: POST {method, reference, paid_on, note} → 201; the freelancer states with evidence that a
// payment the client never declared arrived.
func (h *Handler) recordReceipt(c *fiber.Ctx) error {
	return withMilestone(c, func(v usecase.Viewer, id uuid.UUID, seq int) error {
		var req usecase.PaymentInput
		if !parsed(c, &req) {
			return nil
		}
		view, err := h.Contracts.RecordReceipt(c.Context(), v, id, seq, req)
		if err != nil {
			return fail(c, "record receipt", err)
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

// withPaymentFile parses :id and :fid of a payment file route.
func withPaymentFile(c *fiber.Ctx, fn func(v usecase.Viewer, id, fid uuid.UUID) error) error {
	return withContract(c, func(v usecase.Viewer, id uuid.UUID) error {
		fid, ok := paramID(c, "fid")
		if !ok {
			return Fail(c, fiber.StatusNotFound, "NOT_FOUND", "file not found")
		}
		return fn(v, id, fid)
	})
}

// submitPaymentFile: POST {filename, size, sha256, kind: proof|payee_qr, milestone_seq} → 201 with the PUT URL.
func (h *Handler) submitPaymentFile(c *fiber.Ctx) error {
	return withContract(c, func(v usecase.Viewer, id uuid.UUID) error {
		var req usecase.PaymentFileRequest
		if !parsed(c, &req) {
			return nil
		}
		up, err := h.Files.SubmitPaymentFile(c.Context(), v, id, req)
		if err != nil {
			return fail(c, "submit payment file", err)
		}
		return Created(c, up)
	})
}

// completePaymentFile verifies and scans an upload, in the scan slots of completeAttachment.
func (h *Handler) completePaymentFile(c *fiber.Ctx) error {
	return withPaymentFile(c, func(v usecase.Viewer, id, fid uuid.UUID) error {
		select {
		case h.scans <- struct{}{}:
			defer func() { <-h.scans }()
		default:
			return Fail(c, fiber.StatusServiceUnavailable, "SCAN_UNAVAILABLE", "scan capacity busy; retry shortly")
		}
		a, err := h.Files.CompletePaymentFile(c.Context(), v, id, fid)
		if err != nil {
			return fail(c, "complete payment file", err)
		}
		return OK(c, a)
	})
}

// paymentFileContent streams a payment image, in the download slots of attachmentContent.
func (h *Handler) paymentFileContent(c *fiber.Ctx) error {
	return withPaymentFile(c, func(v usecase.Viewer, id, fid uuid.UUID) error {
		select {
		case h.downloads <- struct{}{}:
			defer func() { <-h.downloads }()
		default:
			return Fail(c, fiber.StatusServiceUnavailable, "SCAN_UNAVAILABLE", "download capacity busy; retry shortly")
		}
		a, data, err := h.Files.PaymentFileContent(c.Context(), &v, id, fid)
		if err != nil {
			return fail(c, "payment file content", err)
		}
		return sendAttachment(c, a, data)
	})
}

// setPayee: PUT {bank_bin, account_no, account_name, qr_file_id} → 200; the freelancer says where to be paid.
func (h *Handler) setPayee(c *fiber.Ctx) error {
	return withContract(c, func(v usecase.Viewer, id uuid.UUID) error {
		var req usecase.PayeeInput
		if !parsed(c, &req) {
			return nil
		}
		view, err := h.Contracts.SetPayee(c.Context(), v, id, req)
		if err != nil {
			return fail(c, "set payee", err)
		}
		return OK(c, view)
	})
}
