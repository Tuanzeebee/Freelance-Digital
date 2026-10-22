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
	api.Get("/contracts/:id/proof", optionalIdentity, read, h.contractProof) // public: hashes only
	api.Get("/contracts/:id", requireIdentity, read, h.getContract)
	api.Put("/contracts/:id", requireIdentity, write, h.updateContract)
	api.Post("/contracts/:id/send", requireIdentity, write, h.sendContract)
	api.Put("/contracts/:id/party", requireIdentity, write, h.setParty)
	api.Post("/contracts/:id/sign", requireIdentity, write, h.signContract)
	api.Post("/contracts/:id/decline", requireIdentity, write, h.declineContract)
	api.Post("/contracts/:id/cancel", requireIdentity, write, h.cancelContract)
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
		}
		if !parsed(c, &req) {
			return nil
		}
		pid, err := uuid.Parse(req.ProposalID)
		if err != nil {
			return FailWithDetails(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid input",
				fiber.Map{"fields": map[string]string{"proposal_id": "must be a proposal id"}})
		}
		cv, err := h.Contracts.Create(c.Context(), v, jobID, pid, nil)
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
