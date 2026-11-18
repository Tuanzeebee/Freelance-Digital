package handler

import (
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/usecase"
)

// registerTopups wires the testnet wallet routes (ADR-054). The two
// /sandbox/topups routes are public: the single-use token is the credential.
func (h *Handler) registerTopups(api fiber.Router, requireIdentity, read fiber.Handler) {
	public := h.rateLimit("sandbox-bank", 10, time.Minute)
	api.Post("/sandbox/topups/:id/preview", public, h.previewTopup)
	api.Post("/sandbox/topups/:id/confirm", public, h.confirmTopup)
	api.Post("/wallet/topups", requireIdentity, h.rateLimit("topup-create", 10, time.Minute), h.createTopup)
	api.Get("/wallet/topups/:id", requireIdentity, read, h.getTopup)
	api.Get("/me/wallet/activity", requireIdentity, read, h.walletActivity)
}

type topupJSON struct {
	ID        string    `json:"id"`
	Status    string    `json:"status"`
	ChainID   int64     `json:"chain_id"`
	AmountWei string    `json:"amount_wei"`
	Address   string    `json:"address"`
	TxHash    string    `json:"tx_hash,omitempty"`
	Reason    string    `json:"reason,omitempty"`
	ExpiresAt time.Time `json:"expires_at"`
}

func toTopupJSON(w *entity.WalletTopup, address string) topupJSON {
	return topupJSON{ID: w.ID.String(), Status: w.Status, ChainID: w.ChainID, AmountWei: w.Amount.String(),
		Address: address, TxHash: w.TxHash, Reason: w.Reason, ExpiresAt: w.ExpiresAt}
}

// maskAddress is what the public page shows of a wallet.
func maskAddress(a string) string {
	if len(a) < 10 {
		return a
	}
	return a[:6] + "…" + a[len(a)-4:]
}

func (h *Handler) createTopup(c *fiber.Ctx) error {
	v, _ := viewer(c)
	var req struct {
		ChainID int64  `json:"chain_id"`
		Pack    string `json:"pack"`
	}
	if err := c.BodyParser(&req); err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid JSON body")
	}
	out, err := h.Topups.Create(c.Context(), v, req.ChainID, req.Pack)
	if err != nil {
		return fail(c, "create top-up", err)
	}
	return success(c, fiber.StatusCreated, fiber.Map{"topup": toTopupJSON(out.Topup, out.Topup.Address), "url": out.URL})
}

func (h *Handler) getTopup(c *fiber.Ctx) error {
	v, _ := viewer(c)
	id, err := uuid.Parse(c.Params("id"))
	if err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "id must be a UUID")
	}
	w, err := h.Topups.Get(c.Context(), v, id)
	if err != nil {
		return fail(c, "get top-up", err)
	}
	return OK(c, toTopupJSON(w, w.Address))
}

// topupToken reads the token from the JSON body: it never travels in a URL
// the servers log.
func topupToken(c *fiber.Ctx) (uuid.UUID, string, error) {
	var req struct {
		Token string `json:"token"`
	}
	id, err := uuid.Parse(c.Params("id"))
	if err != nil || c.BodyParser(&req) != nil || req.Token == "" || len(req.Token) > 64 {
		return uuid.Nil, "", usecase.ErrTopupInvalid
	}
	return id, req.Token, nil
}

func (h *Handler) previewTopup(c *fiber.Ctx) error {
	id, token, err := topupToken(c)
	if err != nil {
		return fail(c, "preview top-up", err)
	}
	w, err := h.Topups.Preview(c.Context(), id, token)
	if err != nil {
		return fail(c, "preview top-up", err)
	}
	return OK(c, toTopupJSON(w, maskAddress(w.Address)))
}

func (h *Handler) confirmTopup(c *fiber.Ctx) error {
	id, token, err := topupToken(c)
	if err != nil {
		return fail(c, "confirm top-up", err)
	}
	w, err := h.Topups.Confirm(c.Context(), id, token)
	if err != nil {
		return fail(c, "confirm top-up", err)
	}
	return OK(c, toTopupJSON(w, maskAddress(w.Address)))
}

func (h *Handler) walletActivity(c *fiber.Ctx) error {
	v, _ := viewer(c)
	items, err := h.Topups.Activity(c.Context(), v)
	if err != nil {
		return fail(c, "wallet activity", err)
	}
	out := make([]fiber.Map, 0, len(items))
	for _, a := range items {
		out = append(out, fiber.Map{"kind": a.Kind, "chain_id": a.ChainID, "amount_wei": a.AmountWei,
			"address": a.Address, "tx_hash": a.TxHash, "status": a.Status, "order_id": a.OrderID, "at": a.At})
	}
	return OK(c, fiber.Map{"items": out})
}
