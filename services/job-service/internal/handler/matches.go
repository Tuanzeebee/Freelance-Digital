package handler

import (
	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/usecase"
)

// jobMatches returns the stored AI matching result of the caller's job (ADR-058).
func (h *Handler) jobMatches(c *fiber.Ctx) error {
	return withJob(c, func(v usecase.Viewer, id uuid.UUID) error {
		mv, err := h.Jobs.Matches(c.Context(), v, id)
		if err != nil {
			return fail(c, "job matches", err)
		}
		return OK(c, mv)
	})
}

// refreshMatches runs matching again for the caller's open job; the result arrives asynchronously.
func (h *Handler) refreshMatches(c *fiber.Ctx) error {
	return withJob(c, func(v usecase.Viewer, id uuid.UUID) error {
		mv, err := h.Jobs.RefreshMatches(c.Context(), v, id)
		if err != nil {
			return fail(c, "refresh job matches", err)
		}
		return Accepted(c, mv)
	})
}
