package handler

import (
	"time"

	"github.com/gofiber/fiber/v2"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/usecase"
)

// myJobStats: ?from&to (RFC3339, [from, to)) &all=true — job and contract figures of the
// caller as client and as freelancer (role dashboards, ADR-061). No money moved: contract value only.
func (h *Handler) myJobStats(c *fiber.Ctx) error {
	return asViewer(c, func(v usecase.Viewer) error {
		r, err := usecase.ParseStatsRange(c.Query("from"), c.Query("to"), c.Query("all"), c.Query("limit"), time.Now())
		if err != nil {
			return fail(c, "job stats", err)
		}
		s, err := h.Contracts.Stats(c.Context(), v, r)
		if err != nil {
			return fail(c, "job stats", err)
		}
		return OK(c, s)
	})
}
