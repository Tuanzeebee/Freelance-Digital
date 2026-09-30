// Package handler is dispute-service's HTTP layer (request/response only).
package handler

import (
	"context"
	"errors"
	"log"
	"net/url"
	"regexp"
	"strconv"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"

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
	Limiter  Limiter
}

var caseNoRe = regexp.MustCompile(`^(DSP|VIO)-\d{4}-\d{6,}$`)

// Register attaches routes. requireIdentity is goauth.InternalAuth: identity
// comes only from gateway-signed X-User-* headers.
func (h *Handler) Register(app *fiber.App, requireIdentity fiber.Handler) {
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

	// staff (roles checked in the usecase; staff who are a party get 403)
	api.Get("/staff/queue", requireIdentity, read, h.staffQueue)
	api.Get("/staff/metrics", requireIdentity, read, h.staffMetrics)
	api.Post("/staff/cases/:case_no/claim", requireIdentity, write, h.claim)
	api.Post("/staff/cases/:case_no/decide", requireIdentity, write, h.decide)
	api.Post("/staff/cases/:case_no/approve", requireIdentity, write, h.approve)
	api.Get("/staff/cases/:case_no/evidence/:id/url", requireIdentity, read, h.evidenceLink)
	// Public: the signed 60s token is the credential; opening it is audited.
	api.Get("/evidence-links/:token", h.rateLimit("link", 60, time.Minute), h.redeemLink)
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
	case errors.Is(err, usecase.ErrNotFound):
		return Fail(c, fiber.StatusNotFound, "NOT_FOUND", "case not found")
	case errors.Is(err, usecase.ErrForbidden):
		return Fail(c, fiber.StatusForbidden, "FORBIDDEN", "your role in this case does not allow this")
	case errors.Is(err, usecase.ErrInvalidState), errors.Is(err, usecase.ErrInvalidTransition):
		return Fail(c, fiber.StatusConflict, "INVALID_STATE", "the case is not in a state that allows this")
	case errors.Is(err, usecase.ErrEvidenceLimit):
		return Fail(c, fiber.StatusConflict, "EVIDENCE_LIMIT", "you reached the file limit for this case")
	case errors.Is(err, usecase.ErrClaimed):
		return Fail(c, fiber.StatusConflict, "CLAIMED", "another moderator is handling this case")
	case errors.Is(err, usecase.ErrNotClaimed):
		return Fail(c, fiber.StatusConflict, "NOT_CLAIMED", "claim the case before deciding it")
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
	PolicyVersion    string     `json:"policy_version"`
	CreatedAt        time.Time  `json:"created_at"`
	UpdatedAt        time.Time  `json:"updated_at"`
	*staffView
}

// staffView adds the review state only staff see.
type staffView struct {
	AssignedTo        *uuid.UUID `json:"assigned_to,omitempty"`
	AssignedAt        *time.Time `json:"assigned_at,omitempty"`
	ProposedOutcome   string     `json:"proposed_outcome,omitempty"`
	ProposedRationale string     `json:"proposed_rationale,omitempty"`
	ProposedBy        *uuid.UUID `json:"proposed_by,omitempty"`
	ProposedAt        *time.Time `json:"proposed_at,omitempty"`
}

func toView(k *entity.Case) caseView {
	v := caseView{CaseNo: k.CaseNo, Kind: string(k.Kind), Status: string(k.Status), OrderID: k.OrderID,
		AssetID: k.AssetID, BuyerID: k.BuyerID, SellerID: k.SellerID, Category: k.Category, Currency: k.Currency,
		DeadlineAt: k.SLADueAt, SellerSilent: k.SellerSilent, BuyerAcceptedAt: k.BuyerAcceptedAt,
		SellerAcceptedAt: k.SellerAcceptedAt, PolicyVersion: k.PolicyVersion, CreatedAt: k.CreatedAt, UpdatedAt: k.UpdatedAt}
	if k.Amount != nil {
		v.Amount = k.Amount.String()
	}
	return v
}

func toStaffView(k *entity.Case) caseView {
	v := toView(k)
	v.staffView = &staffView{AssignedTo: k.AssignedTo, AssignedAt: k.AssignedAt, ProposedOutcome: k.ProposedOutcome,
		ProposedRationale: k.ProposedRationale, ProposedBy: k.ProposedBy, ProposedAt: k.ProposedAt}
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
			"decisions": decisionViews(d.Decisions, isStaffRole(d.Role))}
		if isStaffRole(d.Role) {
			out["analyses"] = d.Analyses // AI + rules, advisory: staff only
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
		Outcome   string `json:"outcome"`
		Rationale string `json:"rationale"`
	}
	if err := c.BodyParser(&req); err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid JSON body")
	}
	return withCase(c, func(v usecase.Viewer, caseNo string) error {
		k, err := h.Cases.Decide(c.Context(), v, caseNo, req.Outcome, req.Rationale)
		if err != nil {
			return fail(c, "decide", err)
		}
		return OK(c, toStaffView(k))
	})
}

func (h *Handler) approve(c *fiber.Ctx) error {
	var req struct {
		Decision string `json:"decision"` // approve | reject
		Note     string `json:"note"`
	}
	if err := c.BodyParser(&req); err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid JSON body")
	}
	if req.Decision != "approve" && req.Decision != "reject" {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "decision must be approve or reject")
	}
	return withCase(c, func(v usecase.Viewer, caseNo string) error {
		k, err := h.Cases.Approve(c.Context(), v, caseNo, req.Decision == "approve", req.Note)
		if err != nil {
			return fail(c, "approve", err)
		}
		return OK(c, toStaffView(k))
	})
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
