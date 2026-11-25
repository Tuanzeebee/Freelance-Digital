package handler

import (
	"github.com/gofiber/fiber/v2"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/usecase"
)

// Retention holds (ADR-062 G1-G3): moderators keep a contract's delivered files out of retention.

// placeHold: POST {reason_code, reason_text} → 201.
func (h *Handler) placeHold(c *fiber.Ctx) error {
	return asViewer(c, func(v usecase.Viewer) error {
		id, ok := paramID(c, "id")
		if !ok {
			return Fail(c, fiber.StatusNotFound, "NOT_FOUND", "contract not found")
		}
		var req usecase.HoldInput
		if !parsed(c, &req) {
			return nil
		}
		r, err := h.Files.PlaceHold(c.Context(), v, id, req)
		if err != nil {
			return fail(c, "place hold", err)
		}
		return Created(c, r)
	})
}

// holds: GET → 200 with the contract's holds, newest first.
func (h *Handler) holds(c *fiber.Ctx) error {
	return asViewer(c, func(v usecase.Viewer) error {
		id, ok := paramID(c, "id")
		if !ok {
			return Fail(c, fiber.StatusNotFound, "NOT_FOUND", "contract not found")
		}
		hs, err := h.Files.Holds(c.Context(), v, id)
		if err != nil {
			return fail(c, "list holds", err)
		}
		return OK(c, hs)
	})
}

// releaseHold: POST {reason} → 200.
func (h *Handler) releaseHold(c *fiber.Ctx) error {
	return asViewer(c, func(v usecase.Viewer) error {
		id, ok := paramID(c, "hid")
		if !ok {
			return Fail(c, fiber.StatusNotFound, "NOT_FOUND", "hold not found")
		}
		var req struct {
			Reason string `json:"reason"`
		}
		if !parsed(c, &req) {
			return nil
		}
		r, err := h.Files.ReleaseHold(c.Context(), v, id, req.Reason)
		if err != nil {
			return fail(c, "release hold", err)
		}
		return OK(c, r)
	})
}
