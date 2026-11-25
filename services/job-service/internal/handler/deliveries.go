package handler

import (
	"strconv"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/usecase"
)

// Delivery routes (docs/planning/delivery-milestone 04, A1-A7): files of a milestone, submissions and
// the client's decision. Responses of A5-A7 are the ContractView, whose deliveries block carries the
// milestone states.

func (h *Handler) registerDeliveries(api fiber.Router, requireIdentity, read, write, upload fiber.Handler) {
	api.Post("/contracts/:id/milestones/:seq/files", requireIdentity, upload, h.submitDeliveryFile)
	api.Post("/contracts/:id/milestones/:seq/files/:fid/complete", requireIdentity, upload, h.completeDeliveryFile)
	api.Delete("/contracts/:id/milestones/:seq/files/:fid", requireIdentity, write, h.removeDeliveryFile)
	api.Get("/contracts/:id/milestones/:seq/files/:fid/content", requireIdentity, read, h.deliveryFileContent)
	api.Post("/contracts/:id/milestones/:seq/deliveries", requireIdentity, write, h.deliver)
	api.Post("/contracts/:id/deliveries/:did/accept", requireIdentity, write, h.acceptDelivery)
	api.Post("/contracts/:id/deliveries/:did/request-revision", requireIdentity, write, h.requestRevision)
}

// withMilestone resolves the caller, the :id contract and the :seq milestone (1-5), then runs fn.
func withMilestone(c *fiber.Ctx, fn func(v usecase.Viewer, id uuid.UUID, seq int) error) error {
	return withContract(c, func(v usecase.Viewer, id uuid.UUID) error {
		seq, err := strconv.Atoi(c.Params("seq"))
		if err != nil || seq < 1 || seq > 5 {
			return Fail(c, fiber.StatusNotFound, "NOT_FOUND", "milestone not found")
		}
		return fn(v, id, seq)
	})
}

// withDeliveryFile adds the :fid file to withMilestone.
func withDeliveryFile(c *fiber.Ctx, fn func(v usecase.Viewer, id uuid.UUID, seq int, fid uuid.UUID) error) error {
	return withMilestone(c, func(v usecase.Viewer, id uuid.UUID, seq int) error {
		fid, ok := paramID(c, "fid")
		if !ok {
			return Fail(c, fiber.StatusNotFound, "NOT_FOUND", "file not found")
		}
		return fn(v, id, seq, fid)
	})
}

// withDelivery resolves the caller, the :id contract and the :did submission.
func withDelivery(c *fiber.Ctx, fn func(v usecase.Viewer, id, did uuid.UUID) error) error {
	return withContract(c, func(v usecase.Viewer, id uuid.UUID) error {
		did, ok := paramID(c, "did")
		if !ok {
			return Fail(c, fiber.StatusNotFound, "NOT_FOUND", "delivery not found")
		}
		return fn(v, id, did)
	})
}

func (h *Handler) submitDeliveryFile(c *fiber.Ctx) error {
	return withMilestone(c, func(v usecase.Viewer, id uuid.UUID, seq int) error {
		var req struct {
			Filename string `json:"filename"`
			Size     int64  `json:"size"`
			SHA256   string `json:"sha256"`
		}
		if !parsed(c, &req) {
			return nil
		}
		up, err := h.Files.SubmitDeliveryFile(c.Context(), v, id, seq,
			usecase.AttachmentRequest{Filename: req.Filename, Size: req.Size, SHA256: req.SHA256})
		if err != nil {
			return fail(c, "submit delivery file", err)
		}
		return Created(c, up)
	})
}

// completeDeliveryFile verifies and scans an upload, in the scan slots of completeAttachment.
func (h *Handler) completeDeliveryFile(c *fiber.Ctx) error {
	return withDeliveryFile(c, func(v usecase.Viewer, id uuid.UUID, seq int, fid uuid.UUID) error {
		select {
		case h.scans <- struct{}{}:
			defer func() { <-h.scans }()
		default:
			return Fail(c, fiber.StatusServiceUnavailable, "SCAN_UNAVAILABLE", "scan capacity busy; retry shortly")
		}
		a, err := h.Files.CompleteDeliveryFile(c.Context(), v, id, seq, fid)
		if err != nil {
			return fail(c, "complete delivery file", err)
		}
		return OK(c, a)
	})
}

func (h *Handler) removeDeliveryFile(c *fiber.Ctx) error {
	return withDeliveryFile(c, func(v usecase.Viewer, id uuid.UUID, seq int, fid uuid.UUID) error {
		if err := h.Files.RemoveDeliveryFile(c.Context(), v, id, seq, fid); err != nil {
			return fail(c, "remove delivery file", err)
		}
		return c.SendStatus(fiber.StatusNoContent)
	})
}

// deliveryFileContent streams a delivery file as a download, in the download slots of attachmentContent.
// A moderator passes ?reason_code=&reason_text= (D6b).
func (h *Handler) deliveryFileContent(c *fiber.Ctx) error {
	return withDeliveryFile(c, func(v usecase.Viewer, id uuid.UUID, seq int, fid uuid.UUID) error {
		select {
		case h.downloads <- struct{}{}:
			defer func() { <-h.downloads }()
		default:
			return Fail(c, fiber.StatusServiceUnavailable, "SCAN_UNAVAILABLE", "download capacity busy; retry shortly")
		}
		a, data, err := h.Files.DeliveryFileContent(c.Context(), &v, id, seq, fid, c.Query("reason_code"), c.Query("reason_text"))
		if err != nil {
			return fail(c, "delivery file content", err)
		}
		return sendAttachment(c, a, data)
	})
}

func (h *Handler) deliver(c *fiber.Ctx) error {
	return withMilestone(c, func(v usecase.Viewer, id uuid.UUID, seq int) error {
		var req struct {
			Note    string      `json:"note"`
			Links   []string    `json:"links"`
			FileIDs []uuid.UUID `json:"file_ids"`
		}
		if !parsed(c, &req) {
			return nil
		}
		view, err := h.Contracts.Deliver(c.Context(), v, id, seq,
			usecase.DeliveryInput{Note: req.Note, Links: req.Links, FileIDs: req.FileIDs})
		if err != nil {
			return fail(c, "deliver", err)
		}
		return Created(c, view)
	})
}

func (h *Handler) acceptDelivery(c *fiber.Ctx) error {
	return withDelivery(c, func(v usecase.Viewer, id, did uuid.UUID) error {
		view, err := h.Contracts.AcceptDelivery(c.Context(), v, id, did)
		if err != nil {
			return fail(c, "accept delivery", err)
		}
		return OK(c, view)
	})
}

func (h *Handler) requestRevision(c *fiber.Ctx) error {
	return withDelivery(c, func(v usecase.Viewer, id, did uuid.UUID) error {
		var req struct {
			Reason       string `json:"reason"`
			CriteriaRefs []int  `json:"criteria_refs"` // contract-v2 only (ADR-062 G11)
		}
		if !parsed(c, &req) {
			return nil
		}
		view, err := h.Contracts.RequestRevision(c.Context(), v, id, did, req.Reason, req.CriteriaRefs)
		if err != nil {
			return fail(c, "request revision", err)
		}
		return OK(c, view)
	})
}

// markFalsePositive is a moderator clearing a strike ClamAV got wrong (D16b): POST {reason} → 201.
func (h *Handler) markFalsePositive(c *fiber.Ctx) error {
	return asViewer(c, func(v usecase.Viewer) error {
		id, ok := paramID(c, "aid")
		if !ok {
			return Fail(c, fiber.StatusNotFound, "NOT_FOUND", "attachment not found")
		}
		var req struct {
			Reason string `json:"reason"`
		}
		if !parsed(c, &req) {
			return nil
		}
		r, err := h.Files.MarkFalsePositive(c.Context(), v, id, req.Reason)
		if err != nil {
			return fail(c, "mark false positive", err)
		}
		return Created(c, r)
	})
}
