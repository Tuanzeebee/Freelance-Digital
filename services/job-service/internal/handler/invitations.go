package handler

import (
	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/usecase"
)

// inviteRequest is the JSON body of POST /jobs/:id/invitations.
type inviteRequest struct {
	FreelancerIDs []string `json:"freelancer_ids"`
	Message       string   `json:"message"`
}

func (h *Handler) invite(c *fiber.Ctx) error {
	return withJob(c, func(v usecase.Viewer, jobID uuid.UUID) error {
		var req inviteRequest
		if err := c.BodyParser(&req); err != nil {
			return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid JSON body")
		}
		ids := make([]uuid.UUID, len(req.FreelancerIDs))
		for i, s := range req.FreelancerIDs {
			id, err := uuid.Parse(s)
			if err != nil {
				return FailWithDetails(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid input",
					fiber.Map{"fields": map[string]string{"freelancer_ids": "must be account ids"}})
			}
			ids[i] = id
		}
		res, err := h.Invitations.Invite(c.Context(), v, jobID, ids, req.Message)
		if err != nil {
			return fail(c, "invite", err)
		}
		return Created(c, res)
	})
}

func (h *Handler) jobInvitations(c *fiber.Ctx) error {
	return withJob(c, func(v usecase.Viewer, jobID uuid.UUID) error {
		items, err := h.Invitations.ForJob(c.Context(), v, jobID)
		if err != nil {
			return fail(c, "job invitations", err)
		}
		return OK(c, fiber.Map{"items": items})
	})
}

func (h *Handler) myInvitations(c *fiber.Ctx) error {
	return asViewer(c, func(v usecase.Viewer) error {
		items, err := h.Invitations.Mine(c.Context(), v)
		if err != nil {
			return fail(c, "my invitations", err)
		}
		return OK(c, fiber.Map{"items": items})
	})
}

func (h *Handler) declineInvitation(c *fiber.Ctx) error {
	return asViewer(c, func(v usecase.Viewer) error {
		id, ok := paramID(c, "iid")
		if !ok {
			return Fail(c, fiber.StatusNotFound, "NOT_FOUND", "invitation not found")
		}
		inv, err := h.Invitations.Decline(c.Context(), v, id)
		if err != nil {
			return fail(c, "decline invitation", err)
		}
		return OK(c, inv)
	})
}
