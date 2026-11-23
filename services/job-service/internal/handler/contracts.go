package handler

import (
	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/usecase"
)

// Contract routes (spec 2026-10-21-dot2 D17). Every response goes through usecase.ContractView, which
// never carries IP, user agent or signature hashes.

func (h *Handler) registerContracts(api fiber.Router, requireIdentity, optionalIdentity, read, write fiber.Handler) {
	api.Post("/jobs/:id/contracts", requireIdentity, write, h.createContract)
	api.Get("/jobs/:id/contracts", requireIdentity, read, h.jobContracts)
	api.Get("/jobs/:id/proof", requireIdentity, read, h.jobProof)
	api.Get("/me/contracts", requireIdentity, read, h.myContracts)
	api.Get("/me/job-stats", requireIdentity, read, h.myJobStats)
	api.Get("/contracts/:id/proof", optionalIdentity, read, h.contractProof) // public: hashes only
	api.Get("/contracts/:id", requireIdentity, read, h.getContract)
	api.Put("/contracts/:id", requireIdentity, write, h.updateContract)
	api.Post("/contracts/:id/send", requireIdentity, write, h.sendContract)
	api.Put("/contracts/:id/party", requireIdentity, write, h.setParty)
	api.Post("/contracts/:id/sign", requireIdentity, write, h.signContract)
	api.Post("/contracts/:id/decline", requireIdentity, write, h.declineContract)
	api.Post("/contracts/:id/cancel", requireIdentity, write, h.cancelContract)
	// Đợt 3 part B: a signed contract is terminated, and the other party may answer once
	api.Post("/contracts/:id/terminate", requireIdentity, write, h.terminateContract)
	api.Post("/contracts/:id/termination-response", requireIdentity, write, h.respondToTermination)
	// Đợt 3 part C: the freelancer's start plan and progress updates on a signed contract
	api.Post("/contracts/:id/start-plan", requireIdentity, write, h.startPlan)
	api.Post("/contracts/:id/progress", requireIdentity, write, h.updateProgress)
	api.Post("/jobs/:id/reopen", requireIdentity, write, h.reopenJob)
}

// withContract resolves the caller and the :id contract, then runs fn.
func withContract(c *fiber.Ctx, fn func(v usecase.Viewer, id uuid.UUID) error) error {
	return asViewer(c, func(v usecase.Viewer) error {
		id, ok := paramID(c, "id")
		if !ok {
			return Fail(c, fiber.StatusNotFound, "NOT_FOUND", "contract not found")
		}
		return fn(v, id)
	})
}

// parsed decodes the JSON body into req, answering 400 when it cannot.
func parsed(c *fiber.Ctx, req any) bool {
	if err := c.BodyParser(req); err != nil {
		_ = Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid JSON body")
		return false
	}
	return true
}

func (h *Handler) createContract(c *fiber.Ctx) error {
	return withJob(c, func(v usecase.Viewer, jobID uuid.UUID) error {
		var req struct {
			ProposalID string `json:"proposal_id"`
			// CopyFrom starts a replacement draft from the job's terminated contract (Đợt 3 B11)
			CopyFrom *struct {
				ContractID    string `json:"contract_id"`
				MilestoneSeqs []int  `json:"milestone_seqs"`
			} `json:"copy_from"`
		}
		if !parsed(c, &req) {
			return nil
		}
		pid, err := uuid.Parse(req.ProposalID)
		if err != nil {
			return FailWithDetails(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid input",
				fiber.Map{"fields": map[string]string{"proposal_id": "must be a proposal id"}})
		}
		var cp *usecase.CopyFrom
		if req.CopyFrom != nil {
			cid, err := uuid.Parse(req.CopyFrom.ContractID)
			if err != nil {
				return FailWithDetails(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid input",
					fiber.Map{"fields": map[string]string{"copy_from.contract_id": "must be a contract id"}})
			}
			cp = &usecase.CopyFrom{ContractID: cid, MilestoneSeqs: req.CopyFrom.MilestoneSeqs}
		}
		cv, err := h.Contracts.Create(c.Context(), v, jobID, pid, cp)
		if err != nil {
			return fail(c, "create contract", err)
		}
		return Created(c, cv)
	})
}

func (h *Handler) jobContracts(c *fiber.Ctx) error {
	return withJob(c, func(v usecase.Viewer, jobID uuid.UUID) error {
		items, err := h.Contracts.ForJob(c.Context(), v, jobID)
		if err != nil {
			return fail(c, "job contracts", err)
		}
		return OK(c, fiber.Map{"items": items})
	})
}

func (h *Handler) jobProof(c *fiber.Ctx) error {
	return withJob(c, func(v usecase.Viewer, jobID uuid.UUID) error {
		p, err := h.Chain.JobProof(c.Context(), v, jobID)
		if err != nil {
			return fail(c, "job proof", err)
		}
		return OK(c, p)
	})
}

func (h *Handler) myContracts(c *fiber.Ctx) error {
	return asViewer(c, func(v usecase.Viewer) error {
		items, err := h.Contracts.Mine(c.Context(), v, c.Query("role"))
		if err != nil {
			return fail(c, "my contracts", err)
		}
		return OK(c, fiber.Map{"items": items})
	})
}

func (h *Handler) contractProof(c *fiber.Ctx) error {
	id, ok := paramID(c, "id")
	if !ok {
		return Fail(c, fiber.StatusNotFound, "NOT_FOUND", "contract not found")
	}
	p, err := h.Chain.ContractProof(c.Context(), id)
	if err != nil {
		return fail(c, "contract proof", err)
	}
	return OK(c, p)
}

func (h *Handler) getContract(c *fiber.Ctx) error {
	return withContract(c, func(v usecase.Viewer, id uuid.UUID) error {
		cv, err := h.Contracts.Get(c.Context(), &v, id)
		if err != nil {
			return fail(c, "get contract", err)
		}
		return OK(c, cv)
	})
}

func (h *Handler) updateContract(c *fiber.Ctx) error {
	return withContract(c, func(v usecase.Viewer, id uuid.UUID) error {
		var req usecase.ContractInput
		if !parsed(c, &req) {
			return nil
		}
		cv, err := h.Contracts.Update(c.Context(), v, id, req)
		if err != nil {
			return fail(c, "update contract", err)
		}
		return OK(c, cv)
	})
}

func (h *Handler) sendContract(c *fiber.Ctx) error {
	return withContract(c, func(v usecase.Viewer, id uuid.UUID) error {
		cv, err := h.Contracts.Send(c.Context(), v, id)
		if err != nil {
			return fail(c, "send contract", err)
		}
		return OK(c, cv)
	})
}

func (h *Handler) setParty(c *fiber.Ctx) error {
	return withContract(c, func(v usecase.Viewer, id uuid.UUID) error {
		var req usecase.PartyInput
		if !parsed(c, &req) {
			return nil
		}
		cv, err := h.Contracts.SetParty(c.Context(), v, id, req)
		if err != nil {
			return fail(c, "contract party", err)
		}
		return OK(c, cv)
	})
}

func (h *Handler) signContract(c *fiber.Ctx) error {
	return withContract(c, func(v usecase.Viewer, id uuid.UUID) error {
		var req struct {
			Version      int    `json:"version"`
			ContractHash string `json:"contract_hash"`
		}
		if !parsed(c, &req) {
			return nil
		}
		cv, err := h.Contracts.Sign(c.Context(), v, id, req.Version, req.ContractHash, c.Get(fiber.HeaderUserAgent))
		if err != nil {
			return fail(c, "sign contract", err)
		}
		return OK(c, cv)
	})
}

type reasonRequest struct {
	Reason string `json:"reason"`
}

func (h *Handler) declineContract(c *fiber.Ctx) error {
	return withContract(c, func(v usecase.Viewer, id uuid.UUID) error {
		var req reasonRequest
		if !parsed(c, &req) {
			return nil
		}
		cv, err := h.Contracts.Decline(c.Context(), v, id, req.Reason)
		if err != nil {
			return fail(c, "decline contract", err)
		}
		return OK(c, cv)
	})
}

func (h *Handler) cancelContract(c *fiber.Ctx) error {
	return withContract(c, func(v usecase.Viewer, id uuid.UUID) error {
		var req reasonRequest
		if !parsed(c, &req) {
			return nil
		}
		cv, err := h.Contracts.Cancel(c.Context(), v, id, req.Reason)
		if err != nil {
			return fail(c, "cancel contract", err)
		}
		return OK(c, cv)
	})
}

func (h *Handler) terminateContract(c *fiber.Ctx) error {
	return withContract(c, func(v usecase.Viewer, id uuid.UUID) error {
		var req struct {
			ReasonCode  string `json:"reason_code"`
			Explanation string `json:"explanation"`
		}
		if !parsed(c, &req) {
			return nil
		}
		cv, err := h.Contracts.Terminate(c.Context(), v, id, req.ReasonCode, req.Explanation)
		if err != nil {
			return fail(c, "terminate contract", err)
		}
		return OK(c, cv)
	})
}

func (h *Handler) respondToTermination(c *fiber.Ctx) error {
	return withContract(c, func(v usecase.Viewer, id uuid.UUID) error {
		var req struct {
			Text string `json:"text"`
		}
		if !parsed(c, &req) {
			return nil
		}
		cv, err := h.Contracts.RespondToTermination(c.Context(), v, id, req.Text)
		if err != nil {
			return fail(c, "termination response", err)
		}
		return OK(c, cv)
	})
}

func (h *Handler) startPlan(c *fiber.Ctx) error {
	return withContract(c, func(v usecase.Viewer, id uuid.UUID) error {
		var req struct {
			StartDate string `json:"start_date"`
			Note      string `json:"note"`
		}
		if !parsed(c, &req) {
			return nil
		}
		cv, err := h.Contracts.StartPlan(c.Context(), v, id, req.StartDate, req.Note)
		if err != nil {
			return fail(c, "start plan", err)
		}
		return OK(c, cv)
	})
}

func (h *Handler) updateProgress(c *fiber.Ctx) error {
	return withContract(c, func(v usecase.Viewer, id uuid.UUID) error {
		var req struct {
			Note         string   `json:"note"`
			ExpectedDate *string  `json:"expected_date"`
			Links        []string `json:"links"`
		}
		if !parsed(c, &req) {
			return nil
		}
		cv, err := h.Contracts.UpdateProgress(c.Context(), v, id, req.Note, req.ExpectedDate, req.Links)
		if err != nil {
			return fail(c, "progress update", err)
		}
		return OK(c, cv)
	})
}

func (h *Handler) reopenJob(c *fiber.Ctx) error {
	return withJob(c, func(v usecase.Viewer, id uuid.UUID) error {
		var req struct {
			Deadline string `json:"deadline"`
		}
		if !parsed(c, &req) {
			return nil
		}
		j, err := h.Jobs.Reopen(c.Context(), v, id, req.Deadline)
		if err != nil {
			return fail(c, "reopen job", err)
		}
		return OK(c, j)
	})
}
