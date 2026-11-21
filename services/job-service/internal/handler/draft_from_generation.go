package handler

import (
	"errors"

	"github.com/gofiber/fiber/v2"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/usecase"
)

type draftFromGenerationBody struct {
	Receipt string `json:"receipt"`
	Output  string `json:"output"`
}

// draftFromGeneration is POST /me/jobs/drafts/from-generation (ADR-060 §9.3): mcp-server posts
// the receipt and output it read from billing itself; the model never supplies them.
func (h *Handler) draftFromGeneration(c *fiber.Ctx) error {
	return asViewer(c, func(v usecase.Viewer) error {
		var b draftFromGenerationBody
		if err := c.BodyParser(&b); err != nil || b.Receipt == "" || b.Output == "" {
			return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "receipt and output are required")
		}
		r, err := h.Jobs.CreateDraftFromGeneration(c.Context(), v, b.Receipt, b.Output)
		var de *usecase.DraftExistsError
		switch {
		case err == nil:
			return Created(c, r)
		case errors.As(err, &de):
			return FailWithDetails(c, fiber.StatusConflict, "DRAFT_ALREADY_EXISTS", "this AI result already made a draft", de.Existing)
		case errors.Is(err, usecase.ErrDraftsOff):
			return Fail(c, fiber.StatusServiceUnavailable, "DRAFTS_UNAVAILABLE", "drafts from AI results are not available")
		case errors.Is(err, usecase.ErrOutputInvalid):
			return Fail(c, fiber.StatusBadRequest, "OUTPUT_INVALID", "the AI result is not a job")
		case errors.Is(err, goauth.ErrReceiptExpired):
			return Fail(c, fiber.StatusGone, "RECEIPT_EXPIRED", "this AI result is older than 24 hours; run it again")
		case errors.Is(err, goauth.ErrReceiptWrongAccount):
			return Fail(c, fiber.StatusForbidden, "RECEIPT_WRONG_ACCOUNT", "this AI result belongs to another account")
		case errors.Is(err, goauth.ErrReceiptWrongAction):
			return Fail(c, fiber.StatusBadRequest, "RECEIPT_WRONG_ACTION", "this AI result is not a job import")
		case errors.Is(err, goauth.ErrReceiptOutputMismatch):
			return Fail(c, fiber.StatusBadRequest, "OUTPUT_MISMATCH", "the AI result was changed")
		case errors.Is(err, goauth.ErrReceiptInvalid):
			return Fail(c, fiber.StatusForbidden, "RECEIPT_INVALID", "the AI result is not signed by Prova")
		}
		return fail(c, "draft from generation", err)
	})
}
