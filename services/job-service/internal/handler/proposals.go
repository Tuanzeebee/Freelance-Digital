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

// ownProposal is a freelancer's own proposal: no moderation flags and no client-side status, which
// only the job's owner sees (spec 2026-10-20-dot1 D4). myProposalItem.Rejected is all they learn.
type ownProposal struct {
	entity.Proposal
	Flags          *struct{} `json:"flags,omitempty"`
	ClientStatus   *struct{} `json:"client_status,omitempty"`
	ClientStatusAt *struct{} `json:"client_status_at,omitempty"`
}

type myProposalItem struct {
	Proposal           any    `json:"proposal"`
	JobTitle           string `json:"job_title"`
	JobStatus          string `json:"job_status"`
	Rejected           bool   `json:"rejected"`
	EndedByTermination bool   `json:"ended_by_termination"`
}

// toOwnProposal is a proposal as its freelancer gets it (submit, withdraw, /me/proposals): never
// the client status, the moderation flags only for a moderator.
func toOwnProposal(v usecase.Viewer, p entity.Proposal) any {
	own := ownProposal{Proposal: p}
	if v.IsModerator() {
		return struct {
			ownProposal
			Flags []string `json:"flags"`
		}{own, p.Flags}
	}
	return own
}

// myProposalItems is the freelancer's list as sent; Rejected is all they learn of the client status.
func myProposalItems(v usecase.Viewer, rows []usecase.ProposalWithJob) []myProposalItem {
	items := make([]myProposalItem, len(rows))
	for i, r := range rows {
		items[i] = myProposalItem{Proposal: toOwnProposal(v, *r.Proposal), JobTitle: r.JobTitle, JobStatus: r.JobStatus,
			Rejected: r.Proposal.ClientStatus == "rejected", EndedByTermination: r.EndedByTermination}
	}
	return items
}

// reconfirmRequest is the JSON body of POST /me/proposals/:pid/reconfirm: the revision the freelancer read, and
// the price and days they keep (or change).
type reconfirmRequest struct {
	Revision int   `json:"revision"`
	PriceVND int64 `json:"price_vnd"`
	Days     int   `json:"days"`
}

// clientStatusRequest is the JSON body of PUT /jobs/:id/proposals/:pid/client-status.
type clientStatusRequest struct {
	Status string `json:"status"`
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
		return Created(c, toOwnProposal(v, *p))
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
		return OK(c, fiber.Map{"items": myProposalItems(v, ps)})
	})
}

// setClientStatus is the owner's triage of one proposal of their job.
func (h *Handler) setClientStatus(c *fiber.Ctx) error {
	return withJob(c, func(v usecase.Viewer, jobID uuid.UUID) error {
		pid, ok := paramID(c, "pid")
		if !ok {
			return Fail(c, fiber.StatusNotFound, "NOT_FOUND", "proposal not found")
		}
		var req clientStatusRequest
		if err := c.BodyParser(&req); err != nil {
			return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid JSON body")
		}
		p, err := h.Proposals.SetClientStatus(c.Context(), v, jobID, pid, req.Status)
		if err != nil {
			return fail(c, "set client status", err)
		}
		return OK(c, toProposal(v, *p))
	})
}

func (h *Handler) reconfirmProposal(c *fiber.Ctx) error {
	return asViewer(c, func(v usecase.Viewer) error {
		id, ok := paramID(c, "pid")
		if !ok {
			return Fail(c, fiber.StatusNotFound, "NOT_FOUND", "proposal not found")
		}
		var req reconfirmRequest
		if err := c.BodyParser(&req); err != nil {
			return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid JSON body")
		}
		p, err := h.Proposals.Reconfirm(c.Context(), v, id, req.Revision, req.PriceVND, req.Days)
		if err != nil {
			return fail(c, "reconfirm proposal", err)
		}
		return OK(c, toOwnProposal(v, *p))
	})
}

func (h *Handler) jobRevisions(c *fiber.Ctx) error {
	return withJob(c, func(v usecase.Viewer, jobID uuid.UUID) error {
		items, err := h.Jobs.Revisions(c.Context(), &v, jobID)
		if err != nil {
			return fail(c, "job revisions", err)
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
		return OK(c, toOwnProposal(v, *p))
	})
}
