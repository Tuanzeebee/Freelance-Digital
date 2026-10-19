package handler

import (
	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/usecase"
)

// proposalRequest is the JSON body of POST /jobs/:id/proposals.
type proposalRequest struct {
	PriceVND    int64  `json:"price_vnd"`
	Days        int    `json:"days"`
	CoverLetter string `json:"cover_letter"`
}

// publicProposal is a proposal without its moderation flags: the nil omitempty
// field shadows the embedded Flags, like publicJob. Only moderators get the flags.
type publicProposal struct {
	entity.Proposal
	Flags *struct{} `json:"flags,omitempty"`
}

func toProposal(v usecase.Viewer, p entity.Proposal) any {
	if v.IsModerator() {
		return p
	}
	return publicProposal{Proposal: p}
}

type proposalWithJob struct {
	Proposal  any    `json:"proposal"`
	JobTitle  string `json:"job_title"`
	JobStatus string `json:"job_status"`
}

func (h *Handler) submitProposal(c *fiber.Ctx) error {
	return withJob(c, func(v usecase.Viewer, jobID uuid.UUID) error {
		var req proposalRequest
		if err := c.BodyParser(&req); err != nil {
			return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid JSON body")
		}
		p, err := h.Proposals.Submit(c.Context(), v, jobID, usecase.ProposalInput(req))
		if err != nil {
			return fail(c, "submit proposal", err)
		}
		return Created(c, toProposal(v, *p))
	})
}

func (h *Handler) jobProposals(c *fiber.Ctx) error {
	return withJob(c, func(v usecase.Viewer, jobID uuid.UUID) error {
		ps, err := h.Proposals.ListForJob(c.Context(), v, jobID)
		if err != nil {
			return fail(c, "list job proposals", err)
		}
		items := make([]any, len(ps))
		for i, p := range ps {
			items[i] = toProposal(v, p)
		}
		return OK(c, fiber.Map{"items": items})
	})
}

func (h *Handler) myProposals(c *fiber.Ctx) error {
	return asViewer(c, func(v usecase.Viewer) error {
		ps, err := h.Proposals.ListMine(c.Context(), v)
		if err != nil {
			return fail(c, "my proposals", err)
		}
		items := make([]proposalWithJob, len(ps))
		for i, p := range ps {
			items[i] = proposalWithJob{Proposal: toProposal(v, *p.Proposal), JobTitle: p.JobTitle, JobStatus: p.JobStatus}
		}
		return OK(c, fiber.Map{"items": items})
	})
}

func (h *Handler) withdrawProposal(c *fiber.Ctx) error {
	return asViewer(c, func(v usecase.Viewer) error {
		id, ok := paramID(c, "pid")
		if !ok {
			return Fail(c, fiber.StatusNotFound, "NOT_FOUND", "proposal not found")
		}
		p, err := h.Proposals.Withdraw(c.Context(), v, id)
		if err != nil {
			return fail(c, "withdraw proposal", err)
		}
		return OK(c, toProposal(v, *p))
	})
}
