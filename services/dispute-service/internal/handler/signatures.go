package handler

import (
	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/usecase"
)

// signedBody is the optional EIP-712 signature on decide/approve (01_DESIGN §6).
type signedBody struct {
	Nonce        string `json:"nonce"`
	Deadline     int64  `json:"deadline"`
	Signature    string `json:"signature"`
	EvidenceHash string `json:"evidence_hash"`
}

func (s *signedBody) toUsecase() *usecase.Signed {
	if s == nil {
		return nil
	}
	return &usecase.Signed{Nonce: s.Nonce, Deadline: s.Deadline, Signature: s.Signature, EvidenceHash: s.EvidenceHash}
}

type walletView struct {
	*entity.ArbiterWallet
	State string `json:"state"`
}

func toWalletView(w *entity.ArbiterWallet) walletView { return walletView{w, w.State()} }

func (h *Handler) decisionTypedData(c *fiber.Ctx) error {
	return withCase(c, func(v usecase.Viewer, caseNo string) error {
		q := c.Query("amount")
		amount, ok := optionalAmount(&q)
		if !ok {
			return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "amount must be a non-negative integer string")
		}
		td, err := h.Cases.DecisionTypedDataAmount(c.Context(), v, caseNo, c.Query("action"), c.Query("outcome"), amount)
		if err != nil {
			return fail(c, "decisionTypedData", err)
		}
		return OK(c, td)
	})
}

func (h *Handler) caseSignatures(c *fiber.Ctx) error {
	return withCase(c, func(v usecase.Viewer, caseNo string) error {
		out, err := h.Cases.VerifyStoredSignatures(c.Context(), v, caseNo)
		if err != nil {
			return fail(c, "caseSignatures", err)
		}
		return OK(c, fiber.Map{"signatures": out})
	})
}

func (h *Handler) registerWallet(c *fiber.Ctx) error {
	v, ok := viewer(c)
	if !ok {
		return Fail(c, fiber.StatusUnauthorized, "UNAUTHORIZED", "sign in first")
	}
	var req struct {
		Wallet    string `json:"wallet"`
		Nonce     string `json:"nonce"`
		Deadline  int64  `json:"deadline"`
		Signature string `json:"signature"`
	}
	if err := c.BodyParser(&req); err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid JSON body")
	}
	w, err := h.Cases.RegisterWallet(c.Context(), v, req.Wallet, req.Nonce, req.Deadline, req.Signature)
	if err != nil {
		return fail(c, "registerWallet", err)
	}
	return Created(c, toWalletView(w))
}

func (h *Handler) wallets(c *fiber.Ctx) error {
	v, ok := viewer(c)
	if !ok {
		return Fail(c, fiber.StatusUnauthorized, "UNAUTHORIZED", "sign in first")
	}
	ws, err := h.Cases.Wallets(c.Context(), v, c.Query("state"))
	if err != nil {
		return fail(c, "wallets", err)
	}
	out := make([]walletView, 0, len(ws))
	for _, w := range ws {
		out = append(out, toWalletView(w))
	}
	return OK(c, fiber.Map{"wallets": out})
}

func (h *Handler) registrationTypedData(c *fiber.Ctx) error {
	v, ok := viewer(c)
	if !ok {
		return Fail(c, fiber.StatusUnauthorized, "UNAUTHORIZED", "sign in first")
	}
	td, err := h.Cases.RegistrationTypedData(v, c.Query("wallet"))
	if err != nil {
		return fail(c, "registrationTypedData", err)
	}
	return OK(c, td)
}

func (h *Handler) walletAction(approve bool) fiber.Handler {
	return func(c *fiber.Ctx) error {
		v, ok := viewer(c)
		if !ok {
			return Fail(c, fiber.StatusUnauthorized, "UNAUTHORIZED", "sign in first")
		}
		id, err := uuid.Parse(c.Params("id"))
		if err != nil {
			return Fail(c, fiber.StatusNotFound, "NOT_FOUND", "wallet not found")
		}
		act := h.Cases.RevokeWallet
		if approve {
			act = h.Cases.ApproveWallet
		}
		w, err := act(c.Context(), v, id)
		if err != nil {
			return fail(c, "walletAction", err)
		}
		return OK(c, toWalletView(w))
	}
}
