package handler

import (
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/usecase"
)

// registerPayouts wires money-out routes (Phase 5). Admin checks live in
// the usecase; bank account numbers leave the service only through the
// audited /instructions reads.
func (h *Handler) registerPayouts(api fiber.Router, requireIdentity, read, write fiber.Handler) {
	api.Get("/me/payout-accounts", requireIdentity, read, h.listAccounts)
	api.Post("/me/payout-accounts", requireIdentity, h.rateLimit("payout-account", 10, time.Hour), h.setAccount)
	api.Delete("/me/payout-accounts/:id", requireIdentity, write, h.deleteAccount)

	api.Get("/admin/payouts", requireIdentity, read, h.listPayouts)
	api.Get("/admin/payouts/:id/instructions", requireIdentity, read, h.payoutInstructions)
	api.Post("/admin/payouts/:id/mark-executed", requireIdentity, write, h.markPayoutPaid)
	api.Get("/admin/refunds", requireIdentity, read, h.listRefunds)
	api.Get("/admin/refunds/:id/instructions", requireIdentity, read, h.refundInstructions)
	api.Post("/admin/refunds/:id/mark-executed", requireIdentity, write, h.markRefundExecuted)
	api.Post("/admin/orders/:id/clawback", requireIdentity, write, h.clawback)
	// ADR-038 D5: commands of the provider executor that stopped for an admin.
	api.Get("/admin/provider-commands", requireIdentity, read, h.listProviderCommands)
	// O11 = A: two admins per resolution (propose → lookup → approve).
	api.Post("/admin/provider-commands/:id/resolutions", requireIdentity, write, h.proposeResolution)
	api.Get("/admin/provider-commands/:id/resolution", requireIdentity, read, h.latestResolution)
	api.Post("/admin/provider-commands/:id/resolution/lookup", requireIdentity, write, h.lookupResolution)
	api.Post("/admin/provider-commands/:id/resolution/approve", requireIdentity, write, h.approveResolution)
}

// commandJSON carries no resolution reason or reference (they stay in the DB).
func commandJSON(c *entity.ProviderCommand) fiber.Map {
	return fiber.Map{"command_id": c.ID, "payout_id": c.PayoutID, "order_id": c.OrderID, "provider": c.Provider,
		"status": c.Status, "currency": c.Currency, "amount": c.Amount.String(), "provider_ref": c.ProviderRef,
		"last_error": c.LastError, "sends": c.Sends, "lookups": c.Lookups, "caused_by": c.CausedBy,
		"resolved_by": c.ResolvedBy, "resolved_at": c.ResolvedAt, "resolution_outcome": c.ResolutionOutcome,
		"created_at": c.CreatedAt, "updated_at": c.UpdatedAt}
}

func (h *Handler) listProviderCommands(c *fiber.Ctx) error {
	who, _ := viewer(c)
	cs, err := h.Payouts.ProviderCommands(c.Context(), who, c.Query("status"))
	if err != nil {
		return fail(c, "list provider commands", err)
	}
	out := make([]fiber.Map, 0, len(cs))
	for _, x := range cs {
		out = append(out, commandJSON(x))
	}
	return OK(c, fiber.Map{"items": out})
}

// resolutionJSON carries the reason and reference: admin endpoints only (the
// approver reads what they approve); never logged.
func resolutionJSON(r *entity.ProviderResolution) fiber.Map {
	return fiber.Map{"resolution_id": r.ID, "command_id": r.CommandID, "outcome": r.Outcome, "reason": r.Reason,
		"transfer_ref": r.TransferRef, "proposed_by": r.ProposedBy, "proposed_at": r.ProposedAt, "expires_at": r.ExpiresAt,
		"status": r.Status, "approved_by": r.ApprovedBy, "approved_at": r.ApprovedAt,
		"lookup": fiber.Map{"at": r.LookupAt, "found": r.LookupFound, "status": r.LookupStatus}}
}

func (h *Handler) proposeResolution(c *fiber.Ctx) error {
	who, _ := viewer(c)
	return withID(c, func(id uuid.UUID) error {
		var req struct {
			Outcome     string `json:"outcome"`
			Reason      string `json:"reason"`
			TransferRef string `json:"transfer_ref"`
		}
		if err := c.BodyParser(&req); err != nil {
			return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid JSON body")
		}
		r, err := h.Payouts.ProposeResolution(c.Context(), who, id,
			usecase.ProposeInput{Outcome: req.Outcome, Reason: req.Reason, TransferRef: req.TransferRef})
		if err != nil {
			return fail(c, "propose resolution", err)
		}
		return success(c, fiber.StatusCreated, resolutionJSON(r))
	})
}

func (h *Handler) latestResolution(c *fiber.Ctx) error {
	who, _ := viewer(c)
	return withID(c, func(id uuid.UUID) error {
		r, err := h.Payouts.LatestResolution(c.Context(), who, id)
		if err != nil {
			return fail(c, "get resolution", err)
		}
		return OK(c, resolutionJSON(r))
	})
}

func (h *Handler) lookupResolution(c *fiber.Ctx) error {
	who, _ := viewer(c)
	return withID(c, func(id uuid.UUID) error {
		r, err := h.Payouts.LookupForResolution(c.Context(), who, id)
		if err != nil {
			return fail(c, "lookup for resolution", err)
		}
		return OK(c, resolutionJSON(r))
	})
}

func (h *Handler) approveResolution(c *fiber.Ctx) error {
	who, _ := viewer(c)
	return withID(c, func(id uuid.UUID) error {
		r, err := h.Payouts.ApproveResolution(c.Context(), who, id)
		if err != nil {
			return fail(c, "approve resolution", err)
		}
		return OK(c, resolutionJSON(r))
	})
}

// accountJSON never carries the full account number.
func accountJSON(a *entity.PayoutAccount) fiber.Map {
	m := fiber.Map{"id": a.ID, "kind": a.Kind, "created_at": a.CreatedAt}
	if a.Kind == entity.AccountBank {
		m["bank_bin"], m["account_number_last4"], m["account_name"] = a.BankBIN, a.Last4, a.AccountName
	} else {
		m["wallet_address"] = a.WalletAddress
	}
	return m
}

func payoutJSON(p *entity.Payout) fiber.Map {
	return fiber.Map{"payout_id": p.ID, "order_id": p.OrderID, "kind": p.Kind, "seller_id": p.SellerID,
		"currency": p.Currency, "amount": p.Amount.String(), "status": p.Status, "executed_ref": p.ExecutedRef,
		"executed_at": p.ExecutedAt, "created_at": p.CreatedAt}
}

func refundJSON(r *entity.Refund) fiber.Map {
	return fiber.Map{"refund_id": r.ID, "order_id": r.OrderID, "payment_id": r.PaymentID, "payment_rail": r.Rail,
		"currency": r.Currency, "amount": r.Amount.String(), "reason": r.Reason, "status": r.Status,
		"executed_ref": r.ExecutedRef, "executed_at": r.ExecutedAt, "created_at": r.CreatedAt}
}

// withID parses :id (404 when it is not a UUID) and runs fn with it.
func withID(c *fiber.Ctx, fn func(uuid.UUID) error) error {
	id, err := uuid.Parse(c.Params("id"))
	if err != nil {
		return Fail(c, fiber.StatusNotFound, "NOT_FOUND", "not found")
	}
	return fn(id)
}

// --- seller

func (h *Handler) listAccounts(c *fiber.Ctx) error {
	who, _ := viewer(c)
	as, err := h.Payouts.Accounts(c.Context(), who)
	if err != nil {
		return fail(c, "list payout accounts", err)
	}
	out := make([]fiber.Map, 0, len(as))
	for i := range as {
		out = append(out, accountJSON(&as[i]))
	}
	return OK(c, fiber.Map{"items": out})
}

func (h *Handler) setAccount(c *fiber.Ctx) error {
	who, _ := viewer(c)
	var req struct {
		Kind          string `json:"kind"`
		BankBIN       string `json:"bank_bin"`
		AccountNumber string `json:"account_number"`
		AccountName   string `json:"account_name"`
		WalletAddress string `json:"wallet_address"`
	}
	if err := c.BodyParser(&req); err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid JSON body")
	}
	a, err := h.Payouts.SetAccount(c.Context(), who, usecase.AccountInput{Kind: req.Kind, BankBIN: req.BankBIN,
		AccountNumber: req.AccountNumber, AccountName: req.AccountName, WalletAddress: req.WalletAddress})
	if err != nil {
		return fail(c, "set payout account", err)
	}
	return success(c, fiber.StatusCreated, accountJSON(a))
}

func (h *Handler) deleteAccount(c *fiber.Ctx) error {
	who, _ := viewer(c)
	return withID(c, func(id uuid.UUID) error {
		if err := h.Payouts.DeleteAccount(c.Context(), who, id); err != nil {
			return fail(c, "delete payout account", err)
		}
		return OK(c, fiber.Map{"deleted": true})
	})
}

// --- admin

func (h *Handler) listPayouts(c *fiber.Ctx) error {
	who, _ := viewer(c)
	items, err := h.Payouts.Payouts(c.Context(), who, c.Query("status"))
	if err != nil {
		return fail(c, "list payouts", err)
	}
	out := make([]fiber.Map, 0, len(items))
	for _, it := range items {
		m := payoutJSON(it.Payout)
		m["account"] = nil // null: waiting for the seller to add one
		if it.Account != nil {
			m["account"] = accountJSON(it.Account)
		}
		out = append(out, m)
	}
	return OK(c, fiber.Map{"items": out})
}

func (h *Handler) payoutInstructions(c *fiber.Ctx) error {
	who, _ := viewer(c)
	return withID(c, func(id uuid.UUID) error {
		in, err := h.Payouts.PayoutInstructions(c.Context(), who, id)
		if err != nil {
			return fail(c, "payout instructions", err)
		}
		m := payoutJSON(in.Payout)
		m["destination"] = fiber.Map{"kind": in.Kind, "bank_bin": in.BankBIN, "account_number": in.AccountNumber,
			"account_name": in.AccountName, "wallet_address": in.WalletAddress}
		return OK(c, m)
	})
}

// executedRef reads {executed_ref} of a mark-executed request.
func executedRef(c *fiber.Ctx) (string, bool) {
	var req struct {
		ExecutedRef string `json:"executed_ref"`
	}
	return req.ExecutedRef, c.BodyParser(&req) == nil
}

func (h *Handler) markPayoutPaid(c *fiber.Ctx) error {
	who, _ := viewer(c)
	return withID(c, func(id uuid.UUID) error {
		ref, ok := executedRef(c)
		if !ok {
			return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid JSON body")
		}
		p, err := h.Payouts.MarkPayoutPaid(c.Context(), who, id, ref)
		if err != nil {
			return fail(c, "mark payout paid", err)
		}
		return OK(c, payoutJSON(p))
	})
}

func (h *Handler) listRefunds(c *fiber.Ctx) error {
	who, _ := viewer(c)
	rs, err := h.Payouts.Refunds(c.Context(), who, c.Query("status"))
	if err != nil {
		return fail(c, "list refunds", err)
	}
	out := make([]fiber.Map, 0, len(rs))
	for i := range rs {
		out = append(out, refundJSON(&rs[i]))
	}
	return OK(c, fiber.Map{"items": out})
}

func (h *Handler) refundInstructions(c *fiber.Ctx) error {
	who, _ := viewer(c)
	return withID(c, func(id uuid.UUID) error {
		in, err := h.Payouts.RefundInstructions(c.Context(), who, id)
		if err != nil {
			return fail(c, "refund instructions", err)
		}
		m := refundJSON(in.Refund)
		m["destination"] = fiber.Map{"payer_account": in.PayerAccount, "payer_name": in.PayerName,
			"payer_wallet": in.PayerWallet, "source_txn": in.SourceTxn}
		return OK(c, m)
	})
}

func (h *Handler) markRefundExecuted(c *fiber.Ctx) error {
	who, _ := viewer(c)
	return withID(c, func(id uuid.UUID) error {
		ref, ok := executedRef(c)
		if !ok {
			return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid JSON body")
		}
		r, err := h.Payouts.MarkRefundExecuted(c.Context(), who, id, ref)
		if err != nil {
			return fail(c, "mark refund executed", err)
		}
		return OK(c, refundJSON(r))
	})
}

func (h *Handler) clawback(c *fiber.Ctx) error {
	who, _ := viewer(c)
	return withID(c, func(id uuid.UUID) error {
		var req struct {
			Amount string `json:"amount"` // decimal string in the order currency
		}
		if err := c.BodyParser(&req); err != nil {
			return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid JSON body")
		}
		amount, err := usecase.ParseAmount(req.Amount)
		if err != nil {
			return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "amount must be a positive integer string")
		}
		res, err := h.Payouts.Clawback(c.Context(), who, id, amount)
		if err != nil {
			return fail(c, "clawback", err)
		}
		return OK(c, fiber.Map{"order_id": id, "amount": amount.String(),
			"from_holdback": res.FromHoldback.String(), "from_reserve": res.FromReserve.String()})
	})
}
