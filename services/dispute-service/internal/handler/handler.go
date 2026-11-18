// Package handler is dispute-service's HTTP layer (request/response only).
package handler

import (
	"context"
	"errors"
	"log"
	"math/big"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"

	mailx "github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/email"
	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/usecase"
)

// Limiter is the rate limiter (redisx.RateLimiter); nil disables it (tests).
type Limiter interface {
	Allow(ctx context.Context, key string, limit int, window time.Duration) (bool, time.Duration, error)
}

// Handler serves the dispute endpoints (spec §9.1, ADR-006).
type Handler struct {
	Cases    *usecase.CaseUsecase
	Evidence *usecase.EvidenceUsecase
	Reports  *usecase.ReportUsecase
	Anchors  *usecase.AnchorUsecase
	Limiter  Limiter
}

var caseNoRe = regexp.MustCompile(`^(DSP|VIO)-\d{4}-\d{6,}$`)

// Register attaches routes. requireIdentity is goauth.InternalAuth: identity
// comes only from gateway-signed X-User-* headers; optionalIdentity lets
// guests through (reports).
func (h *Handler) Register(app *fiber.App, requireIdentity, optionalIdentity fiber.Handler) {
	read := h.rateLimit("read", 120, time.Minute)
	write := h.rateLimit("write", 30, time.Minute)
	upload := h.rateLimit("evidence", 20, time.Minute)

	api := app.Group("/api/v1")
	api.Get("/me/cases", requireIdentity, read, h.myCases)
	api.Get("/cases/:case_no", requireIdentity, read, h.getCase)
	api.Post("/cases/:case_no/messages", requireIdentity, write, h.postMessage)
	api.Post("/cases/:case_no/seller-response", requireIdentity, write, h.sellerResponse)
	api.Post("/cases/:case_no/offer-response", requireIdentity, write, h.offerResponse)
	api.Post("/cases/:case_no/withdraw", requireIdentity, write, h.withdraw)
	api.Post("/cases/:case_no/evidence", requireIdentity, upload, h.submitEvidence)
	api.Post("/cases/:case_no/evidence/:id/complete", requireIdentity, upload, h.completeEvidence)
	api.Get("/cases/:case_no/evidence/:id/content", requireIdentity, read, h.evidenceContent)
	api.Post("/cases/:case_no/accept-decision", requireIdentity, write, h.acceptDecision)
	api.Post("/cases/:case_no/appeals", requireIdentity, write, h.appeal)
	api.Get("/cases/:case_no/timeline", requireIdentity, read, h.timeline)
	// Public (spec §9.1): hashes and enum summaries only; verify with
	// scripts/verify_proof.py against your own RPC.
	api.Get("/cases/:case_no/proof", h.rateLimit("proof", 60, time.Minute), h.proof)

	// violation reports: anyone, guests confirm by email (spec §7.2)
	api.Post("/assets/:asset_id/reports", optionalIdentity, h.rateLimit("report", 10, time.Minute), h.submitReport)
	api.Post("/reports/verify-email", h.rateLimit("report-verify", 20, time.Minute), h.verifyReport)

	// staff (roles checked in the usecase; staff who are a party get 403)
	api.Get("/staff/queue", requireIdentity, read, h.staffQueue)
	api.Get("/staff/metrics", requireIdentity, read, h.staffMetrics)
	api.Post("/staff/cases/:case_no/claim", requireIdentity, write, h.claim)
	api.Post("/staff/cases/:case_no/decide", requireIdentity, write, h.decide)
	api.Post("/staff/cases/:case_no/approve", requireIdentity, write, h.approve)
	api.Post("/staff/cases/:case_no/request-info", requireIdentity, write, h.requestInfo)
	api.Post("/staff/cases/:case_no/enforce", requireIdentity, write, h.enforce)
	api.Post("/staff/cases/:case_no/buyer-abuse", requireIdentity, write, h.buyerAbuse(true))
	api.Post("/staff/cases/:case_no/buyer-abuse/revoke", requireIdentity, write, h.buyerAbuse(false))
	api.Get("/staff/cases/:case_no/evidence/:id/url", requireIdentity, read, h.evidenceLink)
	// EIP-712 signed decisions (01_DESIGN §6): payload to sign, stored signatures re-verified.
	api.Get("/staff/cases/:case_no/typed-data", requireIdentity, read, h.decisionTypedData)
	api.Get("/staff/cases/:case_no/signatures", requireIdentity, read, h.caseSignatures)
	// Arbiter wallets (§6.3): staff register, a second admin approves or revokes.
	// Under /staff because the gateway forwards /staff/* to us; roles are checked in the usecase.
	api.Get("/staff/arbiter-wallets", requireIdentity, read, h.wallets)
	api.Get("/staff/arbiter-wallets/typed-data", requireIdentity, read, h.registrationTypedData)
	api.Post("/staff/arbiter-wallets", requireIdentity, write, h.registerWallet)
	api.Post("/staff/arbiter-wallets/:id/approve", requireIdentity, write, h.walletAction(true))
	api.Post("/staff/arbiter-wallets/:id/revoke", requireIdentity, write, h.walletAction(false))
	// Public: the signed 60s token is the credential; opening it is audited.
	api.Get("/evidence-links/:token", h.rateLimit("link", 60, time.Minute), h.redeemLink)
}

func (h *Handler) rateLimit(scope string, limit int, window time.Duration) fiber.Handler {
	return func(c *fiber.Ctx) error {
		if h.Limiter == nil {
			return c.Next()
		}
		key := "ip:" + clientIP(c)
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

// clientIP is the client address the gateway stamped in X-Forwarded-For
// (it overwrites any client-sent value); c.IP() would be the gateway itself.
func clientIP(c *fiber.Ctx) string {
	if xff := c.Get(fiber.HeaderXForwardedFor); xff != "" {
		return strings.TrimSpace(strings.Split(xff, ",")[0])
	}
	return c.IP()
}

func viewer(c *fiber.Ctx) (usecase.Viewer, bool) {
	ident, ok := goauth.IdentityFromContext(c)
	if !ok {
		return usecase.Viewer{}, false
	}
	v := usecase.Viewer{AccountID: ident.AccountID}
	for _, r := range ident.Roles {
		switch r {
		case "MODERATOR":
			v.Moderator = true
		case "ADMIN":
			v.Admin = true
		case "SUPER_ADMIN":
			v.Admin, v.SuperAdmin = true, true
		}
	}
	return v, true
}

// withCase resolves the viewer and a well-formed case number, then runs fn.
func withCase(c *fiber.Ctx, fn func(v usecase.Viewer, caseNo string) error) error {
	v, ok := viewer(c)
	if !ok {
		return Fail(c, fiber.StatusUnauthorized, "UNAUTHORIZED", "sign in first")
	}
	caseNo := c.Params("case_no")
	if !caseNoRe.MatchString(caseNo) {
		return Fail(c, fiber.StatusNotFound, "NOT_FOUND", "case not found")
	}
	return fn(v, caseNo)
}

// fail maps usecase errors onto the envelope; unknown errors are logged and
// hidden behind 500.
func fail(c *fiber.Ctx, op string, err error) error {
	switch {
	case errors.Is(err, usecase.ErrValidation), errors.Is(err, usecase.ErrUploadMismatch):
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", err.Error())
	case errors.Is(err, usecase.ErrSignatureRequired):
		return Fail(c, fiber.StatusBadRequest, "SIGNATURE_REQUIRED", "sign the decision with your approved arbiter wallet")
	case errors.Is(err, usecase.ErrBadSignature):
		return Fail(c, fiber.StatusBadRequest, "BAD_SIGNATURE", err.Error())
	case errors.Is(err, usecase.ErrSignatureExpired):
		return Fail(c, fiber.StatusBadRequest, "SIGNATURE_EXPIRED", "the signature deadline must be in the next 15 minutes")
	case errors.Is(err, usecase.ErrSignerNotAllowed):
		return Fail(c, fiber.StatusForbidden, "SIGNER_NOT_ALLOWED", "the signer is not your approved arbiter wallet")
	case errors.Is(err, usecase.ErrNonceReused):
		return Fail(c, fiber.StatusConflict, "NONCE_REUSED", "this nonce was already used: sign again")
	case errors.Is(err, usecase.ErrStaleCase):
		return Fail(c, fiber.StatusConflict, "STALE_CASE", "the evidence changed since you signed: reload the case and sign again")
	case errors.Is(err, usecase.ErrWalletExists):
		return Fail(c, fiber.StatusConflict, "WALLET_EXISTS", "you or this address already have a live arbiter wallet: revoke it first")
	case errors.Is(err, usecase.ErrWalletNotFound):
		return Fail(c, fiber.StatusNotFound, "NOT_FOUND", "wallet not found")
	case errors.Is(err, usecase.ErrNotFound):
		return Fail(c, fiber.StatusNotFound, "NOT_FOUND", "case not found")
	case errors.Is(err, usecase.ErrForbidden):
		return Fail(c, fiber.StatusForbidden, "FORBIDDEN", "your role in this case does not allow this")
	case errors.Is(err, usecase.ErrInvalidState), errors.Is(err, usecase.ErrInvalidTransition):
		return Fail(c, fiber.StatusConflict, "INVALID_STATE", "the case is not in a state that allows this")
	case errors.Is(err, usecase.ErrEvidenceLimit):
		return Fail(c, fiber.StatusConflict, "EVIDENCE_LIMIT", "you reached the file limit for this case")
	case errors.Is(err, usecase.ErrAlreadyAppealed):
		return Fail(c, fiber.StatusConflict, "ALREADY_APPEALED", "you already appealed this case")
	case errors.Is(err, usecase.ErrAlreadyRecorded):
		return Fail(c, fiber.StatusConflict, "ALREADY_RECORDED", "this dispute was already recorded as abusive")
	case errors.Is(err, usecase.ErrClaimed):
		return Fail(c, fiber.StatusConflict, "CLAIMED", "another moderator is handling this case")
	case errors.Is(err, usecase.ErrNotClaimed):
		return Fail(c, fiber.StatusConflict, "NOT_CLAIMED", "claim the case before deciding it")
	case errors.Is(err, usecase.ErrUseDispute):
		return Fail(c, fiber.StatusConflict, "USE_DISPUTE", "you have an open dispute on this asset: add to it instead")
	case errors.Is(err, usecase.ErrRateLimited):
		return Fail(c, fiber.StatusTooManyRequests, "RATE_LIMITED", "too many reports today, try again tomorrow")
	case errors.Is(err, usecase.ErrMailUnavailable):
		return Fail(c, fiber.StatusServiceUnavailable, "MAIL_UNAVAILABLE", "could not send the confirmation email; retry shortly")
	case errors.Is(err, usecase.ErrScanUnavailable):
		return Fail(c, fiber.StatusServiceUnavailable, "SCAN_UNAVAILABLE", "the malware scanner is unavailable; retry shortly")
	}
	log.Printf("%s: %v", op, err)
	return Fail(c, fiber.StatusInternalServerError, "INTERNAL", "internal error")
}

// caseView is a case as parties see it (money as a decimal string).
// deadline_at is the current step's deadline: the seller's or buyer's
// answer, analysis, review, or the end of the appeal window.
type caseView struct {
	CaseNo           string     `json:"case_no"`
	Kind             string     `json:"kind"`
	Status           string     `json:"status"`
	OrderID          *uuid.UUID `json:"order_id,omitempty"`
	AssetID          uuid.UUID  `json:"asset_id"`
	BuyerID          *uuid.UUID `json:"buyer_id,omitempty"`
	SellerID         uuid.UUID  `json:"seller_id"`
	Category         string     `json:"category"`
	Currency         string     `json:"currency,omitempty"`
	Amount           string     `json:"amount,omitempty"`
	DeadlineAt       *time.Time `json:"deadline_at,omitempty"`
	SellerSilent     bool       `json:"seller_silent"`
	BuyerAcceptedAt  *time.Time `json:"buyer_accepted_at,omitempty"`
	SellerAcceptedAt *time.Time `json:"seller_accepted_at,omitempty"`
	FrozenUntil      *time.Time `json:"frozen_until,omitempty"`   // violation: asset off sale until
	AwaitingParty    string     `json:"awaiting_party,omitempty"` // AWAITING_INFO: who must answer
	PolicyVersion    string     `json:"policy_version"`
	CreatedAt        time.Time  `json:"created_at"`
	UpdatedAt        time.Time  `json:"updated_at"`
	MaxAmount        string     `json:"max_amount,omitempty"` // post_release: ceiling of a ruling (ADR-053)
	*staffView
}

// optionalAmount parses an optional integer string (nil: absent).
func optionalAmount(s *string) (*big.Int, bool) {
	if s == nil || *s == "" {
		return nil, true
	}
	v, ok := new(big.Int).SetString(*s, 10)
	return v, ok && v.Sign() >= 0
}

// staffView adds the review state only staff see.
type staffView struct {
	AssignedTo        *uuid.UUID `json:"assigned_to,omitempty"`
	AssignedAt        *time.Time `json:"assigned_at,omitempty"`
	ProposedOutcome   string     `json:"proposed_outcome,omitempty"`
	ProposedRationale string     `json:"proposed_rationale,omitempty"`
	ProposedBy        *uuid.UUID `json:"proposed_by,omitempty"`
	ProposedAt        *time.Time `json:"proposed_at,omitempty"`
	FrozenAt          *time.Time `json:"frozen_at,omitempty"`
	FreezeReason      string     `json:"freeze_reason,omitempty"`
	EscalatedAt       *time.Time `json:"escalated_at,omitempty"`    // freeze expired unhandled: admins look
	ProposedAmount    string     `json:"proposed_amount,omitempty"` // post_release four-eyes proposal
}

func toView(k *entity.Case) caseView {
	v := caseView{CaseNo: k.CaseNo, Kind: string(k.Kind), Status: string(k.Status), OrderID: k.OrderID,
		AssetID: k.AssetID, BuyerID: k.BuyerID, SellerID: k.SellerID, Category: k.Category, Currency: k.Currency,
		DeadlineAt: k.SLADueAt, SellerSilent: k.SellerSilent, BuyerAcceptedAt: k.BuyerAcceptedAt,
		SellerAcceptedAt: k.SellerAcceptedAt, FrozenUntil: k.FrozenUntil, AwaitingParty: k.AwaitingParty,
		PolicyVersion: k.PolicyVersion, CreatedAt: k.CreatedAt, UpdatedAt: k.UpdatedAt}
	if k.Amount != nil {
		v.Amount = k.Amount.String()
	}
	if k.MaxAmount != nil {
		v.MaxAmount = k.MaxAmount.String()
	}
	return v
}

func toStaffView(k *entity.Case) caseView {
	v := toView(k)
	v.staffView = &staffView{AssignedTo: k.AssignedTo, AssignedAt: k.AssignedAt, ProposedOutcome: k.ProposedOutcome,
		ProposedRationale: k.ProposedRationale, ProposedBy: k.ProposedBy, ProposedAt: k.ProposedAt,
		FrozenAt: k.FrozenAt, FreezeReason: k.FreezeReason, EscalatedAt: k.EscalatedAt}
	if k.ProposedAmount != nil {
		v.staffView.ProposedAmount = k.ProposedAmount.String()
	}
	return v
}

// decisionView is a ruling as shown to the parties: what and why, not who.
type decisionView struct {
	Stage          string     `json:"stage"`
	DecidedVia     string     `json:"decided_via"`
	Outcome        string     `json:"outcome"`
	Rationale      string     `json:"rationale"`
	RuleID         string     `json:"rule_id,omitempty"`
	PolicyVersion  string     `json:"policy_version"`
	CreatedAt      time.Time  `json:"created_at"`
	DecidedBy      *uuid.UUID `json:"decided_by,omitempty"`      // staff only
	SecondApprover *uuid.UUID `json:"second_approver,omitempty"` // staff only
}

func decisionViews(ds []*entity.Decision, staff bool) []decisionView {
	out := make([]decisionView, len(ds))
	for i, d := range ds {
		out[i] = decisionView{Stage: d.Stage, DecidedVia: d.DecidedVia, Outcome: d.Outcome, Rationale: d.Rationale,
			RuleID: d.RuleID, PolicyVersion: d.PolicyVersion, CreatedAt: d.CreatedAt}
		if staff {
			out[i].DecidedBy, out[i].SecondApprover = d.DecidedBy, d.SecondApprover
		}
	}
	return out
}

// appealView is an appeal as the case shows it: the argument and its new
// evidence for the parties and staff; who filed and who reviews, staff only.
type appealView struct {
	Party          string      `json:"party"`
	Reason         string      `json:"reason"`
	NewEvidenceIDs []uuid.UUID `json:"new_evidence_ids"`
	CreatedAt      time.Time   `json:"created_at"`
	AppellantID    *uuid.UUID  `json:"appellant_id,omitempty"` // staff only
	ReviewerID     *uuid.UUID  `json:"reviewer_id,omitempty"`  // staff only
}

func appealViews(as []*entity.Appeal, staff bool) []appealView {
	out := make([]appealView, len(as))
	for i, a := range as {
		out[i] = appealView{Party: a.Party, Reason: a.Reason, NewEvidenceIDs: a.NewEvidenceIDs, CreatedAt: a.CreatedAt}
		if staff {
			id := a.AppellantID
			out[i].AppellantID, out[i].ReviewerID = &id, a.ReviewerID
		}
	}
	return out
}

// reportView is a report as the case shows it: the claim for everyone in
// the case, who filed it for staff only (never the email itself).
type reportView struct {
	ID             *uuid.UUID `json:"id,omitempty"`
	ReporterID     *uuid.UUID `json:"reporter_id,omitempty"`
	Guest          *bool      `json:"guest,omitempty"`
	BadFaithAt     *time.Time `json:"bad_faith_at,omitempty"`
	ClaimType      string     `json:"claim_type"`
	IsRightsHolder bool       `json:"is_rights_holder"`
	OriginalURL    string     `json:"original_url,omitempty"`
	Statement      string     `json:"statement"`
	CreatedAt      time.Time  `json:"created_at"`
}

func reportViews(rs []*entity.Report, staff bool) []reportView {
	out := make([]reportView, len(rs))
	for i, r := range rs {
		out[i] = reportView{ClaimType: r.ClaimType, IsRightsHolder: r.IsRightsHolder, OriginalURL: r.OriginalURL,
			Statement: r.Statement, CreatedAt: r.CreatedAt}
		if staff {
			id, guest := r.ID, r.ReporterID == nil
			out[i].ID, out[i].ReporterID, out[i].Guest, out[i].BadFaithAt = &id, r.ReporterID, &guest, r.BadFaithAt
		}
	}
	return out
}

func isStaffRole(role string) bool { return role == "moderator" || role == "admin" }

func (h *Handler) myCases(c *fiber.Ctx) error {
	v, ok := viewer(c)
	if !ok {
		return Fail(c, fiber.StatusUnauthorized, "UNAUTHORIZED", "sign in first")
	}
	var orderID *uuid.UUID
	if s := c.Query("order_id"); s != "" {
		id, err := uuid.Parse(s)
		if err != nil {
			return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "order_id must be a UUID")
		}
		orderID = &id
	}
	cs, err := h.Cases.Mine(c.Context(), v, orderID)
	if err != nil {
		return fail(c, "my cases", err)
	}
	out := make([]caseView, len(cs))
	for i, k := range cs {
		out[i] = toView(k)
	}
	return OK(c, fiber.Map{"cases": out})
}

func (h *Handler) getCase(c *fiber.Ctx) error {
	return withCase(c, func(v usecase.Viewer, caseNo string) error {
		d, err := h.Cases.Detail(c.Context(), v, caseNo)
		if err != nil {
			return fail(c, "get case", err)
		}
		cv := toView(d.Case)
		if isStaffRole(d.Role) {
			cv = toStaffView(d.Case)
		}
		out := fiber.Map{"case": cv, "your_role": d.Role, "messages": d.Messages, "evidence": d.Evidence,
			"decisions": decisionViews(d.Decisions, isStaffRole(d.Role)), "now": d.Now}
		if isStaffRole(d.Role) {
			out["analyses"] = d.Analyses // AI + rules, advisory: staff only
			if d.BuyerHistory != nil {
				out["buyer_history"] = d.BuyerHistory // the buyer's other disputes: staff only
			}
		}
		if d.Reports != nil {
			out["reports"] = reportViews(d.Reports, isStaffRole(d.Role))
		}
		if d.Appeals != nil {
			out["appeals"] = appealViews(d.Appeals, isStaffRole(d.Role))
		}
		return OK(c, out)
	})
}

func (h *Handler) postMessage(c *fiber.Ctx) error {
	var req struct {
		Body string `json:"body"`
	}
	if err := c.BodyParser(&req); err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid JSON body")
	}
	return withCase(c, func(v usecase.Viewer, caseNo string) error {
		m, err := h.Cases.PostMessage(c.Context(), v, caseNo, req.Body)
		if err != nil {
			return fail(c, "post message", err)
		}
		return Created(c, m)
	})
}

func (h *Handler) sellerResponse(c *fiber.Ctx) error {
	var req struct {
		Action   string     `json:"action"`
		Message  string     `json:"message"`
		FixDueAt *time.Time `json:"fix_due_at"`
	}
	if err := c.BodyParser(&req); err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid JSON body")
	}
	return withCase(c, func(v usecase.Viewer, caseNo string) error {
		k, err := h.Cases.SellerRespond(c.Context(), v, caseNo,
			usecase.SellerResponse{Action: req.Action, Message: req.Message, FixDueAt: req.FixDueAt})
		if err != nil {
			return fail(c, "seller response", err)
		}
		return OK(c, toView(k))
	})
}

func (h *Handler) offerResponse(c *fiber.Ctx) error {
	var req struct {
		Decision string `json:"decision"` // accept | reject
		Message  string `json:"message"`
	}
	if err := c.BodyParser(&req); err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid JSON body")
	}
	if req.Decision != "accept" && req.Decision != "reject" {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "decision must be accept or reject")
	}
	return withCase(c, func(v usecase.Viewer, caseNo string) error {
		k, err := h.Cases.RespondOffer(c.Context(), v, caseNo, req.Decision == "accept", req.Message)
		if err != nil {
			return fail(c, "offer response", err)
		}
		return OK(c, toView(k))
	})
}

func (h *Handler) withdraw(c *fiber.Ctx) error {
	return withCase(c, func(v usecase.Viewer, caseNo string) error {
		k, err := h.Cases.Withdraw(c.Context(), v, caseNo)
		if err != nil {
			return fail(c, "withdraw", err)
		}
		return OK(c, toView(k))
	})
}

func (h *Handler) submitEvidence(c *fiber.Ctx) error {
	var req struct {
		Kind             string `json:"kind"`
		Filename         string `json:"filename"`
		Size             int64  `json:"size"`
		SHA256           string `json:"sha256"`
		Text             string `json:"text"`
		URL              string `json:"url"`
		Visibility       string `json:"visibility"`
		VisibilityReason string `json:"visibility_reason"`
	}
	if err := c.BodyParser(&req); err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid JSON body")
	}
	return withCase(c, func(v usecase.Viewer, caseNo string) error {
		up, err := h.Evidence.Submit(c.Context(), v, caseNo, usecase.EvidenceRequest{Kind: req.Kind,
			Filename: req.Filename, Size: req.Size, SHA256: req.SHA256, Text: req.Text, URL: req.URL,
			Visibility: req.Visibility, VisibilityReason: req.VisibilityReason})
		if err != nil {
			return fail(c, "submit evidence", err)
		}
		return Created(c, fiber.Map{"evidence": up.Evidence, "upload_url": up.UploadURL, "upload_expires_at": up.ExpiresAt})
	})
}

func evidenceID(c *fiber.Ctx) (uuid.UUID, bool) {
	id, err := uuid.Parse(c.Params("id"))
	return id, err == nil
}

func (h *Handler) completeEvidence(c *fiber.Ctx) error {
	return withCase(c, func(v usecase.Viewer, caseNo string) error {
		id, ok := evidenceID(c)
		if !ok {
			return Fail(c, fiber.StatusNotFound, "NOT_FOUND", "evidence not found")
		}
		e, err := h.Evidence.Complete(c.Context(), v, caseNo, id)
		if err != nil {
			return fail(c, "complete evidence", err)
		}
		return OK(c, e)
	})
}

// evidenceContent streams a decrypted, clean evidence file as a download.
func (h *Handler) evidenceContent(c *fiber.Ctx) error {
	return withCase(c, func(v usecase.Viewer, caseNo string) error {
		id, ok := evidenceID(c)
		if !ok {
			return Fail(c, fiber.StatusNotFound, "NOT_FOUND", "evidence not found")
		}
		e, data, err := h.Evidence.Content(c.Context(), v, caseNo, id)
		if err != nil {
			return fail(c, "evidence content", err)
		}
		return sendFile(c, e, data)
	})
}

// sendFile returns evidence as a download the browser never renders inline.
func sendFile(c *fiber.Ctx, e *entity.Evidence, data []byte) error {
	c.Set(fiber.HeaderContentType, e.MimeType)
	c.Set(fiber.HeaderContentDisposition, "attachment; filename*=UTF-8''"+url.PathEscape(e.Filename))
	c.Set(fiber.HeaderXContentTypeOptions, "nosniff")
	c.Set(fiber.HeaderCacheControl, "no-store")
	return c.Send(data)
}

func (h *Handler) acceptDecision(c *fiber.Ctx) error {
	return withCase(c, func(v usecase.Viewer, caseNo string) error {
		k, err := h.Cases.AcceptDecision(c.Context(), v, caseNo)
		if err != nil {
			return fail(c, "accept decision", err)
		}
		return OK(c, toView(k))
	})
}

func (h *Handler) staffQueue(c *fiber.Ctx) error {
	v, ok := viewer(c)
	if !ok {
		return Fail(c, fiber.StatusUnauthorized, "UNAUTHORIZED", "sign in first")
	}
	cs, err := h.Cases.Queue(c.Context(), v, c.Query("status"), c.Query("kind"))
	if err != nil {
		return fail(c, "staff queue", err)
	}
	out := make([]caseView, len(cs))
	for i, k := range cs {
		out[i] = toStaffView(k)
	}
	return OK(c, fiber.Map{"cases": out})
}

func (h *Handler) claim(c *fiber.Ctx) error {
	return withCase(c, func(v usecase.Viewer, caseNo string) error {
		k, err := h.Cases.Claim(c.Context(), v, caseNo)
		if err != nil {
			return fail(c, "claim", err)
		}
		return OK(c, toStaffView(k))
	})
}

func (h *Handler) decide(c *fiber.Ctx) error {
	var req struct {
		Outcome         string      `json:"outcome"`
		Rationale       string      `json:"rationale"`
		BadFaithReports []uuid.UUID `json:"bad_faith_reports"` // violations: reject only
		Signature       *signedBody `json:"signature"`         // disputes: EIP-712 (§6)
		Amount          *string     `json:"amount"`            // post_release: what the buyer gets back (ADR-053)
	}
	if err := c.BodyParser(&req); err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid JSON body")
	}
	amount, ok := optionalAmount(req.Amount)
	if !ok {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "amount must be a non-negative integer string")
	}
	return withCase(c, func(v usecase.Viewer, caseNo string) error {
		decide := func(ctx context.Context, v usecase.Viewer, caseNo, outcome, rationale string) (*entity.Case, error) {
			return h.Cases.DecideAmount(ctx, v, caseNo, outcome, rationale, amount, req.Signature.toUsecase())
		}
		if strings.HasSuffix(req.Outcome, "_violation") {
			decide = func(ctx context.Context, v usecase.Viewer, caseNo, outcome, rationale string) (*entity.Case, error) {
				return h.Cases.DecideViolation(ctx, v, caseNo, outcome, rationale, req.BadFaithReports)
			}
		}
		k, err := decide(c.Context(), v, caseNo, req.Outcome, req.Rationale)
		if err != nil {
			return fail(c, "decide", err)
		}
		return OK(c, toStaffView(k))
	})
}

func (h *Handler) approve(c *fiber.Ctx) error {
	var req struct {
		Decision  string      `json:"decision"` // approve | reject
		Note      string      `json:"note"`
		Signature *signedBody `json:"signature"` // approving a dispute ruling: EIP-712 (§6)
	}
	if err := c.BodyParser(&req); err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid JSON body")
	}
	if req.Decision != "approve" && req.Decision != "reject" {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "decision must be approve or reject")
	}
	return withCase(c, func(v usecase.Viewer, caseNo string) error {
		k, err := h.Cases.ApproveSigned(c.Context(), v, caseNo, req.Decision == "approve", req.Note, req.Signature.toUsecase())
		if err != nil {
			return fail(c, "approve", err)
		}
		return OK(c, toStaffView(k))
	})
}

// enforce is an admin proposing to enforce a confirmed violation; a second
// admin approves through /approve (D9).
func (h *Handler) enforce(c *fiber.Ctx) error {
	var req struct {
		Rationale string `json:"rationale"`
	}
	if err := c.BodyParser(&req); err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid JSON body")
	}
	return withCase(c, func(v usecase.Viewer, caseNo string) error {
		k, err := h.Cases.ProposeEnforcement(c.Context(), v, caseNo, req.Rationale)
		if err != nil {
			return fail(c, "enforce", err)
		}
		return OK(c, toStaffView(k))
	})
}

// buyerAbuse records (or revokes) a closed order dispute as opened in bad faith (B4.3, admin only).
func (h *Handler) buyerAbuse(record bool) fiber.Handler {
	op, act := "revoke buyer abuse", h.Cases.RevokeBuyerAbuse
	if record {
		op, act = "record buyer abuse", h.Cases.RecordBuyerAbuse
	}
	return func(c *fiber.Ctx) error {
		var req struct {
			Rationale string `json:"rationale"`
		}
		if err := c.BodyParser(&req); err != nil {
			return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid JSON body")
		}
		return withCase(c, func(v usecase.Viewer, caseNo string) error {
			k, err := act(c.Context(), v, caseNo, req.Rationale)
			if err != nil {
				return fail(c, op, err)
			}
			return OK(c, toStaffView(k))
		})
	}
}

func (h *Handler) requestInfo(c *fiber.Ctx) error {
	var req struct {
		Party   string `json:"party"` // reporter | seller
		Message string `json:"message"`
	}
	if err := c.BodyParser(&req); err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid JSON body")
	}
	return withCase(c, func(v usecase.Viewer, caseNo string) error {
		k, err := h.Cases.RequestInfo(c.Context(), v, caseNo, req.Party, req.Message)
		if err != nil {
			return fail(c, "request info", err)
		}
		return OK(c, toStaffView(k))
	})
}

// submitReport files a violation report (guest or signed-in): 201 when it
// joined a case, 202 while a guest's email is unconfirmed.
func (h *Handler) submitReport(c *fiber.Ctx) error {
	assetID, err := uuid.Parse(c.Params("asset_id"))
	if err != nil {
		return Fail(c, fiber.StatusNotFound, "NOT_FOUND", "asset not found")
	}
	var req struct {
		ClaimType      string `json:"claim_type"`
		IsRightsHolder bool   `json:"is_rights_holder"`
		OriginalURL    string `json:"original_url"`
		Statement      string `json:"statement"`
		GoodFaithAck   bool   `json:"good_faith_ack"`
		Email          string `json:"email"` // guests only
	}
	if err := c.BodyParser(&req); err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid JSON body")
	}
	in := usecase.ReportInput{Email: req.Email, ClientIP: clientIP(c), AssetID: assetID, ClaimType: req.ClaimType,
		IsRightsHolder: req.IsRightsHolder, OriginalURL: req.OriginalURL, Statement: req.Statement, GoodFaith: req.GoodFaithAck}
	if v, ok := viewer(c); ok {
		in.Reporter = &v.AccountID
	}
	// The confirmation mail follows the UI language (web sends Accept-Language).
	ctx := mailx.WithLang(c.Context(), mailx.LangFromHeader(c.Get(fiber.HeaderAcceptLanguage)))
	rc, err := h.Reports.Submit(ctx, in)
	switch {
	case errors.Is(err, usecase.ErrNotFound):
		return Fail(c, fiber.StatusNotFound, "NOT_FOUND", "asset not found")
	case errors.Is(err, usecase.ErrForbidden):
		return Fail(c, fiber.StatusForbidden, "FORBIDDEN", "you cannot report your own asset")
	case err != nil:
		return fail(c, "submit report", err)
	case rc.CaseNo != "":
		return Created(c, rc)
	}
	return Accepted(c, rc)
}

// verifyReport redeems a guest's one-time email link. The web page POSTs the
// token, so a mail scanner prefetching the link cannot confirm a report.
func (h *Handler) verifyReport(c *fiber.Ctx) error {
	var req struct {
		Token string `json:"token"`
	}
	if err := c.BodyParser(&req); err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid JSON body")
	}
	rc, err := h.Reports.VerifyEmail(c.Context(), req.Token)
	if errors.Is(err, usecase.ErrNotFound) {
		return Fail(c, fiber.StatusNotFound, "NOT_FOUND", "link expired, already used or invalid")
	}
	if err != nil {
		return fail(c, "verify report", err)
	}
	return OK(c, rc)
}

func (h *Handler) evidenceLink(c *fiber.Ctx) error {
	return withCase(c, func(v usecase.Viewer, caseNo string) error {
		id, ok := evidenceID(c)
		if !ok {
			return Fail(c, fiber.StatusNotFound, "NOT_FOUND", "evidence not found")
		}
		token, exp, err := h.Evidence.StaffLink(c.Context(), v, caseNo, id)
		if err != nil {
			return fail(c, "evidence link", err)
		}
		return OK(c, fiber.Map{"url": "/api/v1/evidence-links/" + token, "expires_at": exp})
	})
}

func (h *Handler) redeemLink(c *fiber.Ctx) error {
	e, data, err := h.Evidence.Redeem(c.Context(), c.Params("token"))
	if errors.Is(err, usecase.ErrNotFound) {
		return Fail(c, fiber.StatusNotFound, "NOT_FOUND", "link expired or invalid")
	}
	if err != nil {
		return fail(c, "redeem link", err)
	}
	return sendFile(c, e, data)
}

func (h *Handler) staffMetrics(c *fiber.Ctx) error {
	v, ok := viewer(c)
	if !ok {
		return Fail(c, fiber.StatusUnauthorized, "UNAUTHORIZED", "sign in first")
	}
	m, err := h.Cases.Metrics(c.Context(), v)
	if err != nil {
		return fail(c, "staff metrics", err)
	}
	out := fiber.Map{"backlog": m.Backlog, "overdue_review": m.OverdueReview, "decisions_by_via": m.DecisionsByVia,
		"ai_comparable": m.AIComparable, "ai_agreed": m.AIAgreed, "ai_agreement_rate": nil}
	if m.AIComparable > 0 {
		out["ai_agreement_rate"] = float64(m.AIAgreed) / float64(m.AIComparable)
	}
	return OK(c, out)
}

// timeline: GET /cases/:case_no/timeline (parties + staff).
func (h *Handler) timeline(c *fiber.Ctx) error {
	return withCase(c, func(v usecase.Viewer, caseNo string) error {
		p, err := h.Anchors.Timeline(c.Context(), v, caseNo)
		if err != nil {
			return fail(c, "timeline", err)
		}
		return OK(c, p)
	})
}

// proof: GET /cases/:case_no/proof (public).
func (h *Handler) proof(c *fiber.Ctx) error {
	caseNo := c.Params("case_no")
	if !caseNoRe.MatchString(caseNo) {
		return Fail(c, fiber.StatusNotFound, "NOT_FOUND", "case not found")
	}
	p, err := h.Anchors.Proof(c.Context(), caseNo)
	if err != nil {
		return fail(c, "proof", err)
	}
	return OK(c, p)
}

// appeal: POST /cases/:case_no/appeals (the losing party, once, with new evidence).
func (h *Handler) appeal(c *fiber.Ctx) error {
	var req struct {
		Reason      string      `json:"reason"`
		EvidenceIDs []uuid.UUID `json:"evidence_ids"`
	}
	if err := c.BodyParser(&req); err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid JSON body")
	}
	return withCase(c, func(v usecase.Viewer, caseNo string) error {
		k, err := h.Cases.Appeal(c.Context(), v, caseNo, usecase.AppealRequest{Reason: req.Reason, EvidenceIDs: req.EvidenceIDs})
		if err != nil {
			return fail(c, "appeal", err)
		}
		return OK(c, toView(k))
	})
}
