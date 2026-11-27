package handler

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"log"
	"math/big"
	"strconv"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/provider"
	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/usecase"
)

// Limiter is the rate limiter (redisx.RateLimiter); nil disables it (tests).
type Limiter interface {
	Allow(ctx context.Context, key string, limit int, window time.Duration) (bool, time.Duration, error)
}

// Handler serves the escrow endpoints (spec §9, ADR-004).
type Handler struct {
	Orders         *usecase.OrderUsecase
	Funding        *usecase.FundingUsecase
	Settle         *usecase.SettleUsecase
	Payouts        *usecase.PayoutUsecase
	Anchors        *usecase.AnchorUsecase
	Dev            *usecase.DevUsecase   // backs /dev/* (served only when DevRoute)
	Topups         *usecase.TopupUsecase // testnet wallet routes (ADR-054); nil = off
	Sandbox        *provider.Sandbox
	SePay          *provider.SePay // nil = SePay webhook off (no secret configured)
	Limiter        Limiter
	SandboxWebhook bool   // serve /payments/webhook/sandbox (development and test only)
	DevRoute       bool   // serve /dev/simulate-payment (never in production)
	ChainID        int64  // wallet rail chain (43113)
	Treasury       string // wallet rail destination, for simulated confirmations
}

// Register attaches routes. requireIdentity is goauth.InternalAuth: identity
// comes only from gateway-signed X-User-* headers.
func (h *Handler) Register(app *fiber.App, requireIdentity fiber.Handler) {
	read := h.rateLimit("read", 120, time.Minute)
	write := h.rateLimit("write", 30, time.Minute)

	api := app.Group("/api/v1")
	// Public: authenticated by the provider signature, limited per IP.
	api.Post("/payments/webhook/:provider", h.rateLimit("webhook", 600, time.Minute), h.webhook)
	// Public: hashes only, so anyone holding an order id can verify its history.
	api.Get("/orders/:id/proof", h.rateLimit("proof", 60, time.Minute), h.orderProof)
	// ADR-050: which licenses of an asset can still be bought (public, no buyer data).
	api.Get("/offers/:id/licenses", h.rateLimit("offers", 120, time.Minute), h.offerLicenses)

	api.Post("/orders", requireIdentity, h.rateLimit("create", 10, time.Minute), h.createOrder)
	api.Get("/orders/payment-methods", requireIdentity, read, h.paymentMethods) // before /orders/:id
	api.Get("/orders/:id", requireIdentity, read, h.getOrder)
	api.Get("/me/orders", requireIdentity, read, h.myOrders)
	api.Get("/orders/:id/timeline", requireIdentity, read, h.orderTimeline)
	api.Get("/me/escrow-summary", requireIdentity, read, h.escrowSummary)
	api.Get("/me/escrow-stats", requireIdentity, read, h.escrowStats)
	api.Post("/orders/:id/cancel", requireIdentity, write, h.cancelOrder)
	api.Post("/orders/:id/chain-submission", requireIdentity, write, h.chainSubmission)
	api.Post("/orders/:id/confirm", requireIdentity, write, h.confirmOrder)
	api.Post("/orders/:id/dispute", requireIdentity, write, h.disputeOrder)
	api.Post("/orders/:id/claims", requireIdentity, write, h.claimOrder)
	api.Post("/admin/orders/:id/resolve", requireIdentity, write, h.resolveOrder)
	api.Get("/admin/payments/unmatched", requireIdentity, read, h.unmatched)
	h.registerPayouts(api, requireIdentity, read, write)
	if h.Topups != nil {
		h.registerTopups(api, requireIdentity, read)
	}
	if h.DevRoute {
		api.Post("/dev/simulate-payment", requireIdentity, write, h.simulatePayment)
		api.Post("/dev/faults", requireIdentity, write, h.setFault)
		api.Get("/dev/clock", requireIdentity, read, h.devClock)
		api.Post("/dev/clock", requireIdentity, write, h.advanceClock)
	}
}

func (h *Handler) rateLimit(scope string, limit int, window time.Duration) fiber.Handler {
	return func(c *fiber.Ctx) error {
		if h.Limiter == nil {
			return c.Next()
		}
		key := "ip:" + c.IP() // gateway overwrites X-Forwarded-For with the client IP
		if ident, ok := goauth.IdentityFromContext(c); ok {
			key = "acct:" + ident.AccountID.String()
		}
		ok, retry, err := h.Limiter.Allow(c.Context(), scope+":"+key, limit, window)
		if err != nil {
			log.Printf("ratelimit %s failing open: %v", scope, err)
			return c.Next()
		}
		if !ok {
			c.Set(fiber.HeaderRetryAfter, strconv.Itoa(int(retry/time.Second)+1))
			return Fail(c, fiber.StatusTooManyRequests, "RATE_LIMITED", "too many requests")
		}
		return c.Next()
	}
}

func viewer(c *fiber.Ctx) (usecase.Viewer, bool) {
	ident, ok := goauth.IdentityFromContext(c)
	if !ok {
		return usecase.Viewer{}, false
	}
	v := usecase.Viewer{AccountID: ident.AccountID, Wallet: ident.Wallet, StepUp: ident.HasAMR("otp")}
	for _, r := range ident.Roles {
		switch r {
		case "ADMIN":
			v.Admin = true
		case "SANDBOX":
			v.Sandbox = true
		}
	}
	return v, true
}

// fail maps usecase errors onto the envelope; unknown errors are logged and
// hidden behind 500.
func fail(c *fiber.Ctx, op string, err error) error {
	var open *usecase.OrderOpenError
	switch {
	case errors.As(err, &open):
		return FailWithDetails(c, fiber.StatusConflict, "ORDER_OPEN",
			"you have an unpaid order for this asset with another payment method; pay or cancel it first",
			fiber.Map{"order_id": open.OrderID})
	case errors.Is(err, usecase.ErrValidation):
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", err.Error())
	case errors.Is(err, usecase.ErrSelfPurchase):
		return Fail(c, fiber.StatusBadRequest, "SELF_PURCHASE", "you cannot buy your own asset")
	case errors.Is(err, usecase.ErrRailUnavailable):
		return Fail(c, fiber.StatusBadRequest, "RAIL_UNAVAILABLE", "this payment method is not available for this asset")
	case errors.Is(err, usecase.ErrWalletRequired):
		return Fail(c, fiber.StatusForbidden, "WALLET_REQUIRED", "connect and verify a wallet (SIWE) to pay with a wallet, or pay by QR")
	case errors.Is(err, usecase.ErrSandboxRequired):
		return Fail(c, fiber.StatusForbidden, "SANDBOX_REQUIRED", "testnet wallet payment is only open to sandbox accounts")
	case errors.Is(err, usecase.ErrSellerWalletMissing):
		return Fail(c, fiber.StatusConflict, "SELLER_WALLET_MISSING", "the seller has not added a wallet for testnet payments")
	case errors.Is(err, usecase.ErrTopupQuota):
		return Fail(c, fiber.StatusTooManyRequests, "TOPUP_QUOTA", "the daily testnet top-up limit is reached")
	case errors.Is(err, usecase.ErrTopupInvalid):
		return Fail(c, fiber.StatusBadRequest, "TOPUP_INVALID", "this top-up link is invalid or has expired")
	case errors.Is(err, usecase.ErrChainManaged):
		return Fail(c, fiber.StatusConflict, "CHAIN_MANAGED", "this payment is executed on chain; it cannot be marked by hand")
	case errors.Is(err, usecase.ErrLicenseSoldOut):
		return Fail(c, fiber.StatusConflict, "LICENSE_SOLD_OUT", "every slot of this license is taken")
	case errors.Is(err, usecase.ErrOfferUnavailable):
		return Fail(c, fiber.StatusConflict, "OFFER_UNAVAILABLE", "this asset is not for sale right now")
	case errors.Is(err, usecase.ErrAlreadyPurchased):
		return Fail(c, fiber.StatusConflict, "ALREADY_PURCHASED", "you already bought this asset")
	case errors.Is(err, usecase.ErrTxAlreadyUsed):
		return Fail(c, fiber.StatusConflict, "TX_ALREADY_USED", "this transaction was already reported for another order")
	case errors.Is(err, usecase.ErrClaimWindowClosed):
		return Fail(c, fiber.StatusConflict, "CLAIM_WINDOW_CLOSED", "the claim window has closed; the order completes automatically")
	case errors.Is(err, usecase.ErrClaimWindowOver):
		return Fail(c, fiber.StatusConflict, "CLAIM_WINDOW_OVER", "the period to report a problem after completion has ended")
	case errors.Is(err, usecase.ErrNoHoldback):
		return Fail(c, fiber.StatusConflict, "NO_HOLDBACK", "nothing is held back on this order any more")
	case errors.Is(err, usecase.ErrAlreadyClaimed):
		return Fail(c, fiber.StatusConflict, "ALREADY_CLAIMED", "this order already has a post-release claim")
	case errors.Is(err, usecase.ErrUsePostReleaseClaim):
		return Fail(c, fiber.StatusConflict, "USE_POST_RELEASE_CLAIM", "the order is completed: report the problem as a post-release claim")
	case errors.Is(err, usecase.ErrForbidden):
		return Fail(c, fiber.StatusForbidden, "FORBIDDEN", "not allowed")
	case errors.Is(err, usecase.ErrPartyAdmin):
		return Fail(c, fiber.StatusForbidden, "PARTY_ADMIN", "an admin who is the buyer or seller cannot settle this order")
	case errors.Is(err, usecase.ErrInvalidState), errors.Is(err, usecase.ErrInvalidTransition):
		return Fail(c, fiber.StatusConflict, "INVALID_STATE", "the order is not in a state that allows this")
	case errors.Is(err, usecase.ErrStepUpRequired):
		return Fail(c, fiber.StatusForbidden, "STEP_UP_REQUIRED", "sign in again with your password and 2FA code, then retry within 15 minutes")
	case errors.Is(err, usecase.ErrPayoutAccountMissing):
		return Fail(c, fiber.StatusConflict, "PAYOUT_ACCOUNT_MISSING", "the seller has not added a payout account for this currency")
	case errors.Is(err, usecase.ErrRefundExceedsPayment):
		return Fail(c, fiber.StatusConflict, "REFUND_EXCEEDS_PAYMENT", "refunds cannot exceed what the buyer paid")
	case errors.Is(err, usecase.ErrProviderManaged):
		return Fail(c, fiber.StatusConflict, "PROVIDER_MANAGED", "payouts are executed by the escrow provider; resolve stuck ones under /admin/provider-commands")
	case errors.Is(err, usecase.ErrSameActor):
		return Fail(c, fiber.StatusForbidden, "SAME_ACTOR", "another admin must take this step: not one who caused the command, and not the proposer")
	case errors.Is(err, usecase.ErrProposalPending):
		return Fail(c, fiber.StatusConflict, "PROPOSAL_PENDING", "another resolution is waiting for approval")
	case errors.Is(err, usecase.ErrProposalExpired):
		return Fail(c, fiber.StatusConflict, "PROPOSAL_EXPIRED", "the proposal expired (24 h) before approval; propose again")
	case errors.Is(err, usecase.ErrNoProposal):
		return Fail(c, fiber.StatusConflict, "NO_PROPOSAL", "no resolution is waiting for approval")
	case errors.Is(err, usecase.ErrLookupRequired):
		return Fail(c, fiber.StatusConflict, "LOOKUP_REQUIRED", "run a Lookup first: 'not transferred' is approved only when the provider answers 'not found' within the last 10 minutes")
	case errors.Is(err, usecase.ErrNoProvider):
		return Fail(c, fiber.StatusConflict, "PROVIDER_NOT_CONFIGURED", "no escrow provider is configured (ESCROW_PROVIDER=manual)")
	case errors.Is(err, usecase.ErrNotFound):
		return Fail(c, fiber.StatusNotFound, "NOT_FOUND", "not found")
	default:
		log.Printf("%s: %v", op, err)
		return Fail(c, fiber.StatusInternalServerError, "INTERNAL", op+" failed")
	}
}

// --- orders

type orderJSON struct {
	OrderID           string          `json:"order_id"`
	OrderCode         string          `json:"order_code"`
	Status            entity.Status   `json:"status"`
	PaymentRail       entity.Rail     `json:"payment_rail"`
	AssetID           string          `json:"asset_id"`
	AssetVersion      int             `json:"asset_version"`
	BuyerID           string          `json:"buyer_id"`
	SellerID          string          `json:"seller_id"`
	Currency          entity.Currency `json:"currency"`
	Amount            string          `json:"amount"` // decimal string: wei does not fit a JS number
	AmountVND         *int64          `json:"amount_vnd"`
	AmountWei         *string         `json:"amount_wei"`
	VerificationLevel string          `json:"verification_level"`
	ClaimWindowDays   int             `json:"claim_window_days"`
	PaymentExpiresAt  time.Time       `json:"payment_expires_at"`
	FundedAt          *time.Time      `json:"funded_at"`
	ClaimWindowEndsAt *time.Time      `json:"claim_window_ends_at"`
	CompletedAt       *time.Time      `json:"completed_at"`
	CreatedAt         time.Time       `json:"created_at"`
	Payment           any             `json:"payment,omitempty"`
	ChainSubmission   *chainJSON      `json:"chain_submission,omitempty"`
	Now               *time.Time      `json:"now,omitempty"` // business clock; list items leave it out
	// ADR-050 license snapshot; license_tier null = a legacy order.
	LicenseTier     *string    `json:"license_tier"`
	LicenseSlots    *int       `json:"license_slots"`
	ProjectName     *string    `json:"project_name"`
	TermsVersion    *string    `json:"terms_version"`
	TermsAcceptedAt *time.Time `json:"terms_accepted_at"`
	// ADR-053: only for the buyer of a COMPLETED order.
	PostRelease *postReleaseJSON `json:"post_release"`
	// ADR-053: days after completion a problem can still be reported (config).
	PostReleaseClaimDays int `json:"post_release_claim_days"`
	// A problem can still be reported after completion on this order's rail.
	PostReleaseClaims bool `json:"post_release_claims"`
}

type postReleaseJSON struct {
	Available bool       `json:"available"`
	Blocked   string     `json:"blocked,omitempty"`
	Deadline  time.Time  `json:"deadline"`
	ClaimDays int        `json:"claim_days"`
	MaxAmount string     `json:"max_amount"`
	Claim     *claimJSON `json:"claim"`
}

type claimJSON struct {
	Status          string    `json:"status"`
	RequestedAmount string    `json:"requested_amount"`
	ApprovedAmount  *string   `json:"approved_amount"`
	CreatedAt       time.Time `json:"created_at"`
}

func toPostReleaseJSON(p *usecase.PostRelease) *postReleaseJSON {
	if p == nil {
		return nil
	}
	j := &postReleaseJSON{Available: p.Available, Blocked: p.Blocked, Deadline: p.Deadline, ClaimDays: p.ClaimDays, MaxAmount: p.MaxAmount.String()}
	if c := p.Claim; c != nil {
		j.Claim = &claimJSON{Status: c.Status, RequestedAmount: c.RequestedAmount.String(), CreatedAt: c.CreatedAt}
		if c.ApprovedAmount != nil {
			s := c.ApprovedAmount.String()
			j.Claim.ApprovedAmount = &s
		}
	}
	return j
}

func nilIfEmpty(s string) *string {
	if s == "" {
		return nil
	}
	return &s
}

// chainJSON is a reported wallet tx and its verification status.
type chainJSON struct {
	TxHash    string    `json:"tx_hash"`
	Status    string    `json:"status"` // PENDING | CONFIRMED | REJECTED
	Reason    string    `json:"reason,omitempty"`
	CreatedAt time.Time `json:"created_at"`
}

func toChainJSON(cs *entity.ChainSubmission) *chainJSON {
	if cs == nil {
		return nil
	}
	return &chainJSON{TxHash: cs.TxHash, Status: cs.Status, Reason: cs.Reason, CreatedAt: cs.CreatedAt}
}

func toJSON(v *usecase.OrderView) orderJSON {
	o := v.Order
	j := orderJSON{OrderID: o.ID.String(), OrderCode: o.OrderCode, Status: o.Status, PaymentRail: o.Rail,
		AssetID: o.AssetID.String(), AssetVersion: o.AssetVersion, BuyerID: o.BuyerID.String(), SellerID: o.SellerID.String(),
		Currency: o.Currency, Amount: o.Amount.String(), VerificationLevel: o.VerificationLevel,
		ClaimWindowDays: o.ClaimWindowDays, PaymentExpiresAt: o.PaymentExpiresAt, FundedAt: o.FundedAt,
		ClaimWindowEndsAt: o.ClaimWindowEndsAt, CompletedAt: o.CompletedAt, CreatedAt: o.CreatedAt,
		ChainSubmission: toChainJSON(v.ChainSubmission),
		LicenseTier:     nilIfEmpty(o.LicenseTier), LicenseSlots: o.LicenseSlots, ProjectName: nilIfEmpty(o.ProjectName),
		TermsVersion: nilIfEmpty(o.TermsVersion), TermsAcceptedAt: o.TermsAcceptedAt}
	if !v.Now.IsZero() {
		j.Now = &v.Now
	}
	if o.Currency == entity.CurrencyVND {
		vnd := o.Amount.Int64()
		j.AmountVND = &vnd
	} else {
		wei := o.Amount.String()
		j.AmountWei = &wei
	}
	switch {
	case v.QR != nil:
		j.Payment = struct {
			provider.QR
			ExpiresAt time.Time `json:"expires_at"`
		}{*v.QR, o.PaymentExpiresAt}
	case v.Wallet != nil:
		j.Payment = v.Wallet
	case v.Escrow != nil:
		j.Payment = v.Escrow
	}
	j.PostRelease, j.PostReleaseClaimDays = toPostReleaseJSON(v.PostRelease), v.ClaimDays
	j.PostReleaseClaims = v.ClaimsAfterRelease
	return j
}

// paymentMethods lists the payment_method values POST /orders accepts here, so
// the UI only offers the wallet demo where it is enabled (ADR-011).
func (h *Handler) paymentMethods(c *fiber.Ctx) error {
	v, _ := viewer(c)
	var assetID *uuid.UUID
	if raw := c.Query("asset_id"); raw != "" {
		id, err := uuid.Parse(raw)
		if err != nil {
			return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "asset_id must be a UUID")
		}
		assetID = &id
	}
	demo := false // a sandbox seller's listing takes no real-money rail
	if assetID != nil && h.Orders != nil {
		var err error
		if demo, err = h.Orders.DemoListing(c.Context(), *assetID); err != nil {
			return fail(c, "payment methods", err)
		}
	}
	methods := []string{}
	if !demo {
		methods = append(methods, usecase.MethodVietQR)
		if h.Treasury != "" && !v.Sandbox { // sandbox accounts pay through the contract
			methods = append(methods, usecase.MethodFujiNative)
		}
	}
	if v.Sandbox && h.Orders != nil {
		ok, err := h.Orders.EscrowAvailable(c.Context(), v, assetID)
		if err != nil {
			return fail(c, "payment methods", err)
		}
		if ok {
			methods = append(methods, usecase.MethodEVMEscrow)
		}
	}
	// sandbox: money here is simulated (development/test: sandbox webhook and
	// provider); the web shows the N5 banner on it (01_DESIGN §5).
	return OK(c, fiber.Map{"methods": methods, "sandbox": h.DevRoute})
}

func (h *Handler) createOrder(c *fiber.Ctx) error {
	buyer, _ := viewer(c)
	var req struct {
		AssetID       string `json:"asset_id"`
		PaymentMethod string `json:"payment_method"`
		// ADR-050: license to buy ("" = cheapest), the end product for
		// Commercial, and the buyer's acceptance of the license terms.
		License     string `json:"license"`
		ProjectName string `json:"project_name"`
		AcceptTerms bool   `json:"accept_terms"`
	}
	if err := c.BodyParser(&req); err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid JSON body")
	}
	assetID, err := uuid.Parse(req.AssetID)
	if err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "asset_id must be a UUID")
	}
	o, created, err := h.Orders.CreateOrder(c.Context(), buyer, usecase.OrderInput{AssetID: assetID,
		Method: req.PaymentMethod, License: req.License, ProjectName: req.ProjectName, AcceptTerms: req.AcceptTerms})
	if err != nil {
		return fail(c, "create order", err)
	}
	v, err := h.Orders.View(c.Context(), buyer, o)
	if err != nil {
		return fail(c, "create order", err)
	}
	if created {
		return success(c, fiber.StatusCreated, toJSON(v))
	}
	return OK(c, toJSON(v)) // the identical open order, returned again
}

func (h *Handler) getOrder(c *fiber.Ctx) error {
	who, _ := viewer(c)
	id, err := uuid.Parse(c.Params("id"))
	if err != nil {
		return Fail(c, fiber.StatusNotFound, "NOT_FOUND", "order not found")
	}
	v, err := h.Orders.Get(c.Context(), who, id)
	if err != nil {
		return fail(c, "get order", err)
	}
	return OK(c, toJSON(v))
}

// offerLicenses: GET /offers/:id/licenses (public, ADR-050).
func (h *Handler) offerLicenses(c *fiber.Ctx) error {
	return withID(c, func(id uuid.UUID) error {
		a, err := h.Orders.Availability(c.Context(), id)
		if err != nil {
			return fail(c, "offer licenses", err)
		}
		return OK(c, a)
	})
}

// orderProof: GET /orders/:id/proof (public). Verify with scripts/verify_proof.py.
func (h *Handler) orderProof(c *fiber.Ctx) error {
	return withID(c, func(id uuid.UUID) error {
		p, err := h.Anchors.Proof(c.Context(), id)
		if err != nil {
			return fail(c, "order proof", err)
		}
		return OK(c, p)
	})
}

func (h *Handler) orderTimeline(c *fiber.Ctx) error {
	who, _ := viewer(c)
	return withID(c, func(id uuid.UUID) error {
		t, err := h.Orders.Timeline(c.Context(), who, id)
		if err != nil {
			return fail(c, "order timeline", err)
		}
		return OK(c, t)
	})
}

func (h *Handler) escrowSummary(c *fiber.Ctx) error {
	who, _ := viewer(c)
	s, err := h.Orders.Summary(c.Context(), who)
	if err != nil {
		return fail(c, "escrow summary", err)
	}
	return OK(c, s)
}

// escrowStats: ?from&to (RFC3339, [from, to)) &all=true &limit=1..500 — the
// viewer's spending and earnings (role dashboards, ADR-061).
func (h *Handler) escrowStats(c *fiber.Ctx) error {
	who, _ := viewer(c)
	r, err := usecase.ParseStatsRange(c.Query("from"), c.Query("to"), c.Query("all"), c.Query("limit"), time.Now())
	if err != nil {
		return fail(c, "escrow stats", err)
	}
	s, err := h.Orders.Stats(c.Context(), who, r)
	if err != nil {
		return fail(c, "escrow stats", err)
	}
	return OK(c, s)
}

// myOrders: ?role=buyer|seller (default buyer) &asset_id=<uuid> &status=<STATUS>. Newest 50,
// without payment instructions (GET /orders/:id has those).
func (h *Handler) myOrders(c *fiber.Ctx) error {
	who, _ := viewer(c)
	role := c.Query("role", "buyer")
	if role != "buyer" && role != "seller" {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "role must be buyer or seller")
	}
	var assetID *uuid.UUID
	if s := c.Query("asset_id"); s != "" {
		id, err := uuid.Parse(s)
		if err != nil {
			return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "asset_id must be a UUID")
		}
		assetID = &id
	}
	items, err := h.Orders.Mine(c.Context(), who, role == "seller", assetID, entity.Status(c.Query("status")))
	if err != nil {
		return fail(c, "list orders", err)
	}
	out := make([]fiber.Map, 0, len(items))
	for _, it := range items {
		j := toJSON(&usecase.OrderView{Order: it.Order})
		out = append(out, fiber.Map{"order": j, "asset_title": it.Title})
	}
	return OK(c, fiber.Map{"items": out})
}

func (h *Handler) cancelOrder(c *fiber.Ctx) error {
	buyer, _ := viewer(c)
	id, err := uuid.Parse(c.Params("id"))
	if err != nil {
		return Fail(c, fiber.StatusNotFound, "NOT_FOUND", "order not found")
	}
	o, err := h.Orders.Cancel(c.Context(), buyer, id)
	if err != nil {
		return fail(c, "cancel order", err)
	}
	v, err := h.Orders.View(c.Context(), buyer, o)
	if err != nil {
		return fail(c, "cancel order", err)
	}
	return OK(c, toJSON(v))
}

func (h *Handler) chainSubmission(c *fiber.Ctx) error {
	buyer, _ := viewer(c)
	id, err := uuid.Parse(c.Params("id"))
	if err != nil {
		return Fail(c, fiber.StatusNotFound, "NOT_FOUND", "order not found")
	}
	var req struct {
		ChainID int64  `json:"chain_id"`
		TxHash  string `json:"tx_hash"`
	}
	if err := c.BodyParser(&req); err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid JSON body")
	}
	if req.ChainID != h.ChainID {
		return Fail(c, fiber.StatusBadRequest, "WRONG_CHAIN", "switch your wallet to Avalanche Fuji (43113)")
	}
	cs, err := h.Orders.SubmitChainTx(c.Context(), buyer, id, req.TxHash)
	if err != nil {
		return fail(c, "chain submission", err)
	}
	// 202: the hash is only a hint until blockchain-service confirms it.
	return Accepted(c, toChainJSON(cs))
}

// --- settlement

// orderAction parses :id, runs a settle usecase and answers with the order.
func (h *Handler) orderAction(c *fiber.Ctx, op string, run func(usecase.Viewer, uuid.UUID) (*entity.Order, error)) error {
	who, _ := viewer(c)
	id, err := uuid.Parse(c.Params("id"))
	if err != nil {
		return Fail(c, fiber.StatusNotFound, "NOT_FOUND", "order not found")
	}
	o, err := run(who, id)
	if err != nil {
		return fail(c, op, err)
	}
	v, err := h.Orders.View(c.Context(), who, o)
	if err != nil {
		return fail(c, op, err)
	}
	return OK(c, toJSON(v))
}

func (h *Handler) confirmOrder(c *fiber.Ctx) error {
	return h.orderAction(c, "confirm order", func(who usecase.Viewer, id uuid.UUID) (*entity.Order, error) {
		return h.Settle.Confirm(c.Context(), who, id)
	})
}

func (h *Handler) disputeOrder(c *fiber.Ctx) error {
	var req struct {
		Reason   string `json:"reason"`
		Category string `json:"category"` // optional, spec 06 §5.1
	}
	if err := c.BodyParser(&req); err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid JSON body")
	}
	return h.orderAction(c, "dispute order", func(who usecase.Viewer, id uuid.UUID) (*entity.Order, error) {
		return h.Settle.Dispute(c.Context(), who, id, req.Reason, req.Category)
	})
}

// claimOrder opens a post-release claim on a COMPLETED order (ADR-053).
func (h *Handler) claimOrder(c *fiber.Ctx) error {
	var req struct {
		Category        string `json:"category"`
		Reason          string `json:"reason"`
		RequestedAmount string `json:"requested_amount"` // integer string, smallest unit
	}
	if err := c.BodyParser(&req); err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid JSON body")
	}
	amount, ok := new(big.Int).SetString(req.RequestedAmount, 10)
	if !ok || amount.Sign() <= 0 {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "requested_amount must be a positive integer string")
	}
	who, _ := viewer(c)
	id, err := uuid.Parse(c.Params("id"))
	if err != nil {
		return Fail(c, fiber.StatusNotFound, "NOT_FOUND", "order not found")
	}
	o, err := h.Settle.OpenClaim(c.Context(), who, id, usecase.ClaimInput{Category: req.Category, Reason: req.Reason, RequestedAmount: amount})
	if err != nil {
		return fail(c, "open claim", err)
	}
	v, err := h.Orders.View(c.Context(), who, o)
	if err != nil {
		return fail(c, "open claim", err)
	}
	return success(c, fiber.StatusCreated, toJSON(v))
}

// resolveOrder is the break-glass admin seam (ADR-004 P12); M06 decisions
// normally arrive as dispute.resolved (ADR-006 Q3).
func (h *Handler) resolveOrder(c *fiber.Ctx) error {
	var req struct {
		Outcome string `json:"outcome"`
	}
	if err := c.BodyParser(&req); err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid JSON body")
	}
	return h.orderAction(c, "resolve dispute", func(who usecase.Viewer, id uuid.UUID) (*entity.Order, error) {
		return h.Settle.Resolve(c.Context(), who, id, req.Outcome)
	})
}

// --- payments

func (h *Handler) webhook(c *fiber.Ctx) error {
	name := c.Params("provider")
	var in entity.IncomingPayment
	var err error
	var audit string // constant provider name for the log, never the raw path param
	switch {
	case name == provider.SandboxName && h.SandboxWebhook:
		audit = provider.SandboxName
		in, err = h.Sandbox.Parse(c.Body(), c.Get(provider.SignatureHeader))
	case name == provider.SePayName && h.SePay != nil:
		audit = provider.SePayName
		in, err = h.SePay.Parse(c.Body(), c.Get(provider.SePaySignatureHeader), c.Get(provider.SePayTimestampHeader))
	default:
		return Fail(c, fiber.StatusNotFound, "UNKNOWN_PROVIDER", "unknown payment provider")
	}
	if errors.Is(err, provider.ErrBadSignature) {
		log.Printf("AUDIT webhook %s rejected: bad signature from %s", audit, c.IP())
		return Fail(c, fiber.StatusUnauthorized, "BAD_SIGNATURE", "invalid webhook signature")
	}
	if errors.Is(err, provider.ErrIgnored) {
		log.Printf("webhook %s ignored", audit) // value-free: never log body, account, payer, amount
		return webhookIgnored(c)
	}
	if err != nil {
		log.Printf("webhook %s bad payload", audit)
		return Fail(c, fiber.StatusBadRequest, "BAD_PAYLOAD", "invalid webhook payload")
	}
	return h.fund(c, in)
}

// webhookIgnored acknowledges a signed delivery that is not a credit to us, so
// the provider stops retrying. E3 (ADR-037) confirmed SePay accepts the standard envelope; change the reply here only.
func webhookIgnored(c *fiber.Ctx) error { return OK(c, fiber.Map{"ignored": true}) }

func (h *Handler) fund(c *fiber.Ctx, in entity.IncomingPayment) error {
	res, err := h.Funding.Fund(c.Context(), in)
	if err != nil {
		// 5xx makes the provider retry; Fund is idempotent per txn id.
		log.Printf("fund %s/%s: %v", in.Provider, in.TxnID, err)
		return Fail(c, fiber.StatusInternalServerError, "INTERNAL", "payment could not be recorded, retry")
	}
	return OK(c, fiber.Map{"match_status": res.Match, "order_id": res.OrderID, "duplicate": res.Duplicate})
}

func (h *Handler) unmatched(c *fiber.Ctx) error {
	if who, _ := viewer(c); !who.Admin {
		return Fail(c, fiber.StatusForbidden, "FORBIDDEN", "admin only")
	}
	ps, err := h.Funding.Unmatched(c.Context())
	if err != nil {
		return fail(c, "unmatched payments", err)
	}
	out := make([]fiber.Map, 0, len(ps))
	for _, p := range ps {
		out = append(out, fiber.Map{"payment_id": p.ID, "provider": p.Provider, "provider_txn_id": p.TxnID,
			"payment_rail": p.Rail, "currency": p.Currency, "amount": p.Amount.String(), "content": p.Content,
			"payer_wallet": p.PayerWallet, "received_at": p.ReceivedAt})
	}
	return OK(c, out)
}

// simulatePayment (dev/demo only) produces the same signed input a real
// provider or the chain verifier would, then runs the real pipeline:
// FIAT_QR → signed sandbox webhook; ONCHAIN_WALLET → payment.chain_confirmed.
func (h *Handler) simulatePayment(c *fiber.Ctx) error {
	buyer, _ := viewer(c)
	var req struct {
		OrderID string `json:"order_id"`
		Amount  string `json:"amount"`  // override to test mismatches; default = order amount
		Content string `json:"content"` // FIAT_QR transfer content; default = order code
	}
	if err := c.BodyParser(&req); err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid JSON body")
	}
	id, err := uuid.Parse(req.OrderID)
	if err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "order_id must be a UUID")
	}
	v, err := h.Orders.Get(c.Context(), buyer, id)
	if err != nil {
		return fail(c, "simulate payment", err)
	}
	o := v.Order
	if o.BuyerID != buyer.AccountID {
		return Fail(c, fiber.StatusForbidden, "FORBIDDEN", "only the buyer can simulate paying")
	}
	amount := o.Amount.String()
	if req.Amount != "" {
		if _, err := usecase.ParseAmount(req.Amount); err != nil {
			return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "amount must be a positive integer string")
		}
		amount = req.Amount
	}
	now := time.Now().UTC()
	if o.Rail == entity.RailOnchainWallet {
		txHash := "0x" + randHex(32)
		payload, _ := json.Marshal(map[string]any{
			"event_id": uuid.NewString(), "schema_version": 1, "order_id": o.ID, "chain_id": o.ChainID,
			"tx_hash": txHash, "from": o.PayerWallet, "to": h.Treasury, "amount_wei": amount,
			"data": "0x" + hex.EncodeToString(o.ChainRef), "block_number": 1, "confirmations": 3, "at": now,
		})
		if err := h.Funding.ApplyChainConfirmed(c.Context(), payload); err != nil {
			return fail(c, "simulate payment", err)
		}
		return OK(c, fiber.Map{"simulated": "payment.chain_confirmed", "tx_hash": txHash})
	}
	vnd, err := strconv.ParseInt(amount, 10, 64)
	if err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "amount too large for VND")
	}
	content := req.Content
	if content == "" {
		content = "CT " + o.OrderCode + " thanh toan"
	}
	body, _ := json.Marshal(provider.Webhook{TxnID: "SIM" + randHex(8), Amount: vnd, Content: content,
		AccountNo: "0123456789", AccountName: "NGUYEN VAN SANDBOX", ReceivedAt: now})
	in, err := h.Sandbox.Parse(body, h.Sandbox.Sign(body)) // same verification path as the real webhook
	if err != nil {
		return fail(c, "simulate payment", err)
	}
	return h.fund(c, in)
}

// setFault (dev/test only) injects a sandbox escrow provider fault
// (ADR-038 D6): the next `count` payouts or refunds behave as `mode`.
func (h *Handler) setFault(c *fiber.Ctx) error {
	v, _ := viewer(c)
	var req struct {
		Kind      string `json:"kind"`
		Mode      string `json:"mode"`
		Count     int    `json:"count"`
		LatencyMS int    `json:"latency_ms"`
	}
	if err := c.BodyParser(&req); err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid JSON body")
	}
	in := usecase.FaultRequest{Kind: req.Kind, Mode: req.Mode, Count: req.Count, LatencyMS: req.LatencyMS}
	if err := h.Dev.SetFault(c.Context(), v, in); err != nil {
		return fail(c, "set fault", err)
	}
	return OK(c, fiber.Map{"kind": req.Kind, "mode": req.Mode, "count": req.Count})
}

// devClock / advanceClock (dev/test only): the demo clock (ADR-038 D6).
func (h *Handler) devClock(c *fiber.Ctx) error {
	v, _ := viewer(c)
	off, err := h.Dev.ClockOffset(c.Context(), v)
	if err != nil {
		return fail(c, "dev clock", err)
	}
	return OK(c, clockJSON(off))
}

func (h *Handler) advanceClock(c *fiber.Ctx) error {
	v, _ := viewer(c)
	var req struct {
		AdvanceSeconds int64 `json:"advance_seconds"`
	}
	if err := c.BodyParser(&req); err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid JSON body")
	}
	off, err := h.Dev.AdvanceClock(c.Context(), v, req.AdvanceSeconds)
	if err != nil {
		return fail(c, "advance clock", err)
	}
	return OK(c, clockJSON(off))
}

func clockJSON(off time.Duration) fiber.Map {
	return fiber.Map{"offset_seconds": int64(off / time.Second), "demo_now": time.Now().UTC().Add(off)}
}

func randHex(n int) string {
	b := make([]byte, n)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}
