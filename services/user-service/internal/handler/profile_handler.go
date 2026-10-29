package handler

import (
	"errors"
	"io"
	"strconv"
	"strings"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/imaging"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/usecase"
)

// ProfileHandler mounts the Module 02 surface (02_PROFILE_PORTFOLIO.md §3).
// Phase 2 implements profile-1/2/4; skills, reviews, portfolio and KYC stay
// 501 stubs until their phases.
type ProfileHandler struct {
	uc        *usecase.ProfileUsecase
	reviews   *usecase.ReviewUsecase
	portfolio *usecase.PortfolioUsecase
	kyc       *usecase.KYCUsecase
}

// NewProfileHandler builds the handler. Usecases may be nil only in
// route-shape tests (contract test) — requests would panic, registration won't.
func NewProfileHandler(uc *usecase.ProfileUsecase, reviews *usecase.ReviewUsecase, portfolio *usecase.PortfolioUsecase, kyc *usecase.KYCUsecase) *ProfileHandler {
	return &ProfileHandler{uc: uc, reviews: reviews, portfolio: portfolio, kyc: kyc}
}

// Register mounts all 13 endpoints. requireIdentity / optionalIdentity are
// the D6 middlewares (goauth.InternalAuth): identity is verified by the
// gateway and propagated via HMAC-signed X-User-* headers — profile routes
// never verify JWTs. optionalIdentity lets guests through but still resolves
// the viewer on public routes (a private profile is visible to its owner).
// requireService guards /internal/* service-to-service reads (never proxied
// by the gateway).
func (h *ProfileHandler) Register(r fiber.Router, requireIdentity, optionalIdentity, requireService fiber.Handler) {
	p := r.Group("/profiles")

	// literal "me" routes MUST be registered before the :username wildcards
	p.Get("/me", requireIdentity, h.getOwn)
	p.Patch("/me", requireIdentity, h.updateOwn)
	p.Post("/me/avatar", requireIdentity, h.uploadAvatar)
	p.Put("/me/skills", requireIdentity, h.putSkills)
	p.Get("/me/review-eligibility", requireIdentity, h.myEligibility)
	p.Get("/me/kyc", requireIdentity, h.getKYC)
	p.Post("/me/kyc", requireIdentity, h.postKYC)

	p.Get("/:username", optionalIdentity, h.getPublic)
	p.Get("/:username/portfolio", optionalIdentity, h.listPortfolio)
	p.Get("/:username/reviews", optionalIdentity, h.listReviews)

	r.Get("/skills", h.getCatalog)
	// not under /profiles: "cards" is a valid username there (spec 2026-10-20-dot1 D5)
	r.Get("/profile-cards", requireIdentity, h.getCards)
	r.Get("/username-available", h.usernameAvailable)
	r.Post("/reviews", requireIdentity, h.createReview)

	// spec §3 "gRPC profile.ListSkills / GetRatingSummary" — served as
	// internal HTTP until the platform grows a gRPC stack. Callers: M04/M03/M05.
	r.Get("/internal/profile-skills", requireService, h.internalListSkills)
	r.Get("/internal/rating-summary", requireService, h.internalRatingSummary)
	r.Get("/internal/public-profiles", requireService, h.internalPublicProfiles)

	// spec §12 "gRPC profile.AdminListKyc / AdminReviewKyc" — internal HTTP
	// for the M11 admin queue. Blocked at the gateway like every /internal/*.
	r.Get("/internal/kyc/pending", requireService, h.internalKYCPending)
	r.Post("/internal/kyc/review", requireService, h.internalKYCReview)
	r.Get("/internal/kyc/:id/image", requireService, h.internalKYCImage)
}

// identity pulls the gateway-verified caller (set by goauth.InternalAuth).
func identity(c *fiber.Ctx) (*goauth.Identity, error) {
	ident, ok := goauth.IdentityFromContext(c)
	if !ok {
		// requireIdentity should make this unreachable; belt and braces.
		return nil, Fail(c, fiber.StatusUnauthorized, "UNAUTHORIZED", "missing identity")
	}
	return ident, nil
}

// ---- profile-1: GET /profiles/me ----

func (h *ProfileHandler) getOwn(c *fiber.Ctx) error {
	ident, err := identity(c)
	if ident == nil {
		return err
	}
	p, err := h.uc.GetOwn(c.Context(), ident.AccountID)
	if err != nil {
		return mapProfileError(c, err)
	}
	return OK(c, p)
}

// ---- profile-2: PATCH /profiles/me ----

type updateProfileRequest struct {
	Location     *string   `json:"location"`
	Timezone     *string   `json:"timezone"`
	ContactEmail *string   `json:"contact_email"`
	Github       *string   `json:"github"`
	Twitter      *string   `json:"twitter"`
	Telegram     *string   `json:"telegram"`
	PortfolioURL *string   `json:"portfolio_url"`
	Username     *string   `json:"username"`
	DisplayName  *string   `json:"display_name"`
	Bio          *string   `json:"bio"`
	Headline     *string   `json:"headline"`
	Country      *string   `json:"country"`
	Languages    *[]string `json:"languages"`
	HourlyRate   *string   `json:"hourly_rate"`
	Availability *string   `json:"availability"`
	Visibility   *string   `json:"visibility"`
}

func (h *ProfileHandler) updateOwn(c *fiber.Ctx) error {
	ident, err := identity(c)
	if ident == nil {
		return err
	}
	var req updateProfileRequest
	if err := c.BodyParser(&req); err != nil {
		return Fail(c, fiber.StatusBadRequest, "INVALID_BODY", "malformed JSON")
	}
	p, err := h.uc.UpdateOwn(c.Context(), ident.AccountID, ident.Roles, usecase.UpdateProfileInput{
		Location:     req.Location,
		Timezone:     req.Timezone,
		ContactEmail: req.ContactEmail,
		Github:       req.Github,
		Twitter:      req.Twitter,
		Telegram:     req.Telegram,
		PortfolioURL: req.PortfolioURL,
		Username:     req.Username,
		DisplayName:  req.DisplayName,
		Bio:          req.Bio,
		Headline:     req.Headline,
		Country:      req.Country,
		Languages:    req.Languages,
		HourlyRate:   req.HourlyRate,
		Availability: req.Availability,
		Visibility:   req.Visibility,
	})
	if err != nil {
		return mapProfileError(c, err)
	}
	return OK(c, p)
}

// ---- profile-2: POST /profiles/me/avatar (multipart field "file") ----

func (h *ProfileHandler) uploadAvatar(c *fiber.Ctx) error {
	ident, err := identity(c)
	if ident == nil {
		return err
	}
	fh, err := c.FormFile("file")
	if err != nil {
		return Fail(c, fiber.StatusBadRequest, "INVALID_BODY", `multipart field "file" required`)
	}
	if fh.Size > imaging.MaxUploadBytes {
		return Fail(c, fiber.StatusBadRequest, "IMAGE_TOO_LARGE", "max 5MB")
	}
	f, err := fh.Open()
	if err != nil {
		return Fail(c, fiber.StatusBadRequest, "INVALID_BODY", "unreadable upload")
	}
	defer f.Close()
	data, err := io.ReadAll(io.LimitReader(f, imaging.MaxUploadBytes+1))
	if err != nil {
		return Fail(c, fiber.StatusBadRequest, "INVALID_BODY", "unreadable upload")
	}

	urls, err := h.uc.UploadAvatar(c.Context(), ident.AccountID, ident.Roles, data)
	if err != nil {
		return mapProfileError(c, err)
	}
	return OK(c, fiber.Map{"avatar_urls": urls})
}

// ---- profile-4: GET /profiles/:username ----

func (h *ProfileHandler) getPublic(c *fiber.Ctx) error {
	viewer := uuid.Nil
	if ident, ok := goauth.IdentityFromContext(c); ok {
		viewer = ident.AccountID
	}
	pub, err := h.uc.GetPublic(c.Context(), c.Params("username"), viewer)
	if err != nil {
		return mapProfileError(c, err)
	}
	if pub.Visibility == "unlisted" {
		c.Set("X-Robots-Tag", "noindex") // §4.2: reachable by link, never indexed
	}
	return OK(c, pub)
}

// ---- wave 1: GET /profile-cards?ids= (applicants, invitations, access log) ----

func (h *ProfileHandler) getCards(c *fiber.Ctx) error {
	ident, err := identity(c)
	if ident == nil {
		return err
	}
	raw := strings.Split(c.Query("ids"), ",")
	if raw[0] == "" {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "ids required")
	}
	if len(raw) > usecase.MaxProfileCards {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "at most 50 ids")
	}
	ids := make([]uuid.UUID, len(raw))
	for i, s := range raw {
		id, err := uuid.Parse(strings.TrimSpace(s))
		if err != nil {
			return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "bad uuid in ids")
		}
		ids[i] = id
	}
	cards, err := h.uc.GetCards(c.Context(), ids, ident.AccountID)
	if err != nil {
		return mapProfileError(c, err)
	}
	return OK(c, fiber.Map{"cards": cards})
}

// ---- profile-2: GET /username-available?u= ----

func (h *ProfileHandler) usernameAvailable(c *fiber.Ctx) error {
	u := c.Query("u")
	if u == "" {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "query param u required")
	}
	available, err := h.uc.CheckUsername(c.Context(), u)
	if err != nil {
		return mapProfileError(c, err)
	}
	return OK(c, fiber.Map{"username": u, "available": available})
}

// ---- profile-5: GET /skills ----

func (h *ProfileHandler) getCatalog(c *fiber.Ctx) error {
	skills, err := h.uc.ListCatalog(c.Context())
	if err != nil {
		return mapProfileError(c, err)
	}
	c.Set(fiber.HeaderCacheControl, "public, max-age=3600") // spec §3: cache 1h
	return OK(c, skills)
}

// ---- profile-5: PUT /profiles/me/skills (replace whole set) ----

type putSkillsRequest struct {
	Skills []struct {
		SkillID uuid.UUID `json:"skill_id"`
		Level   string    `json:"level"`
		Years   int16     `json:"years"`
	} `json:"skills"`
}

func (h *ProfileHandler) putSkills(c *fiber.Ctx) error {
	ident, err := identity(c)
	if ident == nil {
		return err
	}
	var req putSkillsRequest
	if err := c.BodyParser(&req); err != nil {
		return Fail(c, fiber.StatusBadRequest, "INVALID_BODY", "malformed JSON")
	}
	in := make([]usecase.SkillInput, len(req.Skills))
	for i, s := range req.Skills {
		in[i] = usecase.SkillInput{SkillID: s.SkillID, Level: s.Level, Years: s.Years}
	}
	skills, err := h.uc.SetSkills(c.Context(), ident.AccountID, ident.Roles, in)
	if err != nil {
		return mapProfileError(c, err)
	}
	return OK(c, fiber.Map{"skills": skills})
}

// ---- internal: GET /internal/profile-skills?profile_ids=a,b (ai-service) ----

const maxInternalSkillLookup = 500

func (h *ProfileHandler) internalListSkills(c *fiber.Ctx) error {
	raw := strings.Split(c.Query("profile_ids"), ",")
	if len(raw) == 0 || raw[0] == "" {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "profile_ids required")
	}
	if len(raw) > maxInternalSkillLookup {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "too many profile_ids")
	}
	ids := make([]uuid.UUID, 0, len(raw))
	for _, r := range raw {
		id, err := uuid.Parse(strings.TrimSpace(r))
		if err != nil {
			return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "bad profile id")
		}
		ids = append(ids, id)
	}
	byProfile, err := h.uc.ListSkillsByProfiles(c.Context(), ids)
	if err != nil {
		return mapProfileError(c, err)
	}
	out := make(map[string]any, len(byProfile))
	for id, skills := range byProfile {
		out[id.String()] = skills
	}
	return OK(c, fiber.Map{"skills_by_profile": out})
}

// ---- profile-7: reviews (§4.4) ----

type createReviewRequest struct {
	EscrowID uuid.UUID `json:"escrow_id"`
	Rating   int16     `json:"rating"`
	Comment  string    `json:"comment"`
}

func (h *ProfileHandler) createReview(c *fiber.Ctx) error {
	ident, err := identity(c)
	if ident == nil {
		return err
	}
	var req createReviewRequest
	if err := c.BodyParser(&req); err != nil {
		return Fail(c, fiber.StatusBadRequest, "INVALID_BODY", "malformed JSON")
	}
	rv, err := h.reviews.CreateReview(c.Context(), ident.AccountID, req.EscrowID, req.Rating, req.Comment)
	if err != nil {
		return mapProfileError(c, err)
	}
	return Created(c, rv)
}

func (h *ProfileHandler) myEligibility(c *fiber.Ctx) error {
	ident, err := identity(c)
	if ident == nil {
		return err
	}
	items, err := h.reviews.ListMyEligibility(c.Context(), ident.AccountID)
	if err != nil {
		return mapProfileError(c, err)
	}
	return OK(c, fiber.Map{"eligible": items})
}

func (h *ProfileHandler) listReviews(c *fiber.Ctx) error {
	viewer := uuid.Nil
	if ident, ok := goauth.IdentityFromContext(c); ok {
		viewer = ident.AccountID
	}
	limit := c.QueryInt("limit", 20)
	offset := c.QueryInt("offset", 0)
	items, err := h.reviews.ListReviews(c.Context(), c.Params("username"), viewer, limit, offset)
	if err != nil {
		return mapProfileError(c, err)
	}
	return OK(c, fiber.Map{"reviews": items, "limit": limit, "offset": offset})
}

// ---- profile-3: GET /profiles/:username/portfolio (materialized read) ----

func (h *ProfileHandler) listPortfolio(c *fiber.Ctx) error {
	viewer := uuid.Nil
	if ident, ok := goauth.IdentityFromContext(c); ok {
		viewer = ident.AccountID
	}
	limit := c.QueryInt("limit", 20)
	offset := c.QueryInt("offset", 0)
	page, err := h.portfolio.ListPortfolio(c.Context(), c.Params("username"), viewer, c.Query("kind"), limit, offset)
	if err != nil {
		return mapProfileError(c, err)
	}
	return OK(c, fiber.Map{"items": page.Items, "counts": page.Counts, "kind": c.Query("kind"), "limit": limit, "offset": offset})
}

// ---- internal: GET /internal/public-profiles?account_ids= (notification/dispute) ----

func (h *ProfileHandler) internalPublicProfiles(c *fiber.Ctx) error {
	ids, err := parseUUIDList(c, "account_ids")
	if err != nil {
		return err
	}
	refs, err := h.uc.GetPublicProfiles(c.Context(), ids)
	if err != nil {
		return mapProfileError(c, err)
	}
	return OK(c, fiber.Map{"profiles": refs})
}

// parseUUIDList reads a comma-separated uuid query param (max 500).
func parseUUIDList(c *fiber.Ctx, param string) ([]uuid.UUID, error) {
	raw := strings.Split(c.Query(param), ",")
	if len(raw) == 0 || raw[0] == "" {
		return nil, Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", param+" required")
	}
	if len(raw) > maxInternalSkillLookup {
		return nil, Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "too many "+param)
	}
	ids := make([]uuid.UUID, 0, len(raw))
	for _, r := range raw {
		id, err := uuid.Parse(strings.TrimSpace(r))
		if err != nil {
			return nil, Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "bad uuid in "+param)
		}
		ids = append(ids, id)
	}
	return ids, nil
}

// ---- internal: GET /internal/rating-summary?account_ids= (M03/M05 cards) ----

func (h *ProfileHandler) internalRatingSummary(c *fiber.Ctx) error {
	raw := strings.Split(c.Query("account_ids"), ",")
	if len(raw) == 0 || raw[0] == "" {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "account_ids required")
	}
	if len(raw) > maxInternalSkillLookup {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "too many account_ids")
	}
	ids := make([]uuid.UUID, 0, len(raw))
	for _, r := range raw {
		id, err := uuid.Parse(strings.TrimSpace(r))
		if err != nil {
			return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "bad account id")
		}
		ids = append(ids, id)
	}
	sums, err := h.reviews.RatingSummary(c.Context(), ids)
	if err != nil {
		return mapProfileError(c, err)
	}
	return OK(c, fiber.Map{"summaries": sums})
}

// ---- profile-6: KYC (§6.4) ----

func (h *ProfileHandler) getKYC(c *fiber.Ctx) error {
	ident, err := identity(c)
	if ident == nil {
		return err
	}
	view, err := h.kyc.GetOwn(c.Context(), ident.AccountID)
	if err != nil {
		return mapProfileError(c, err)
	}
	return OK(c, view)
}

// postKYC accepts multipart fields: doc_type + files front (required),
// back, selfie. Returns 202 — OCR runs async (§6.4 step 3).
func (h *ProfileHandler) postKYC(c *fiber.Ctx) error {
	ident, err := identity(c)
	if ident == nil {
		return err
	}
	in := usecase.SubmitInput{DocType: c.FormValue("doc_type")}
	for _, part := range []struct {
		field string
		dst   *[]byte
	}{{"front", &in.Front}, {"back", &in.Back}, {"selfie", &in.Selfie}} {
		fh, err := c.FormFile(part.field)
		if err != nil {
			continue // optional parts; usecase enforces front
		}
		if fh.Size > imaging.MaxUploadBytes {
			return Fail(c, fiber.StatusBadRequest, "IMAGE_TOO_LARGE", "max 5MB per document")
		}
		f, err := fh.Open()
		if err != nil {
			return Fail(c, fiber.StatusBadRequest, "INVALID_BODY", "unreadable upload")
		}
		data, err := io.ReadAll(io.LimitReader(f, imaging.MaxUploadBytes+1))
		_ = f.Close()
		if err != nil {
			return Fail(c, fiber.StatusBadRequest, "INVALID_BODY", "unreadable upload")
		}
		*part.dst = data
	}

	sub, err := h.kyc.Submit(c.Context(), ident.AccountID, in)
	if err != nil {
		return mapProfileError(c, err)
	}
	return Accepted(c, fiber.Map{"submission_id": sub.ID, "status": sub.Status})
}

// ---- internal: M11 admin queue ----

func (h *ProfileHandler) internalKYCPending(c *fiber.Ctx) error {
	items, err := h.kyc.ListPending(c.Context(), c.QueryInt("limit", 20), c.QueryInt("offset", 0))
	if err != nil {
		return mapProfileError(c, err)
	}
	return OK(c, fiber.Map{"pending": items})
}

type kycReviewRequest struct {
	SubmissionID uuid.UUID `json:"submission_id"`
	Approved     bool      `json:"approved"`
	ReviewedBy   uuid.UUID `json:"reviewed_by"`
	Reason       string    `json:"reason"`
}

func (h *ProfileHandler) internalKYCReview(c *fiber.Ctx) error {
	var req kycReviewRequest
	if err := c.BodyParser(&req); err != nil {
		return Fail(c, fiber.StatusBadRequest, "INVALID_BODY", "malformed JSON")
	}
	sub, err := h.kyc.Review(c.Context(), req.SubmissionID, req.Approved, req.ReviewedBy, req.Reason)
	if err != nil {
		return mapProfileError(c, err)
	}
	return OK(c, fiber.Map{"submission_id": sub.ID, "status": sub.Status})
}

func (h *ProfileHandler) internalKYCImage(c *fiber.Ctx) error {
	id, err := uuid.Parse(c.Params("id"))
	if err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "bad submission id")
	}
	img, err := h.kyc.AdminImage(c.Context(), id, c.Query("side", "front"), c.Get("X-Admin-Id"))
	if err != nil {
		return mapProfileError(c, err)
	}
	c.Set(fiber.HeaderContentType, "image/jpeg")
	c.Set(fiber.HeaderCacheControl, "no-store") // PII: never cache
	return c.Send(img)
}

// ---- error mapping (02 spec §3 note: reuse Module 01 §8 format) ----

func mapProfileError(c *fiber.Ctx, err error) error {
	// One invalid field: its own code, so the client shows the message under that field.
	var field *usecase.FieldError
	if errors.As(err, &field) {
		return Fail(c, fiber.StatusBadRequest, field.Code, field.Field+" is invalid")
	}
	switch {
	case errors.Is(err, usecase.ErrProfileNotFound):
		return Fail(c, fiber.StatusNotFound, "PROFILE_NOT_FOUND", "profile not found")
	case errors.Is(err, usecase.ErrUsernameInvalid):
		return Fail(c, fiber.StatusBadRequest, "USERNAME_INVALID", "3-30 chars, lowercase letters/digits/inner hyphens")
	case errors.Is(err, usecase.ErrUsernameReserved):
		return Fail(c, fiber.StatusBadRequest, "USERNAME_RESERVED", "this username cannot be used")
	case errors.Is(err, usecase.ErrUsernameTaken):
		return Fail(c, fiber.StatusConflict, "USERNAME_TAKEN", "username already in use")
	case errors.Is(err, usecase.ErrUsernameLocked):
		return Fail(c, fiber.StatusForbidden, "USERNAME_LOCKED", "username can only be changed once")
	case errors.Is(err, usecase.ErrFieldNotAllowed):
		return Fail(c, fiber.StatusForbidden, "FIELD_NOT_ALLOWED", "field not allowed for your role")
	case errors.Is(err, usecase.ErrFreelancerOnly):
		return Fail(c, fiber.StatusForbidden, "FREELANCER_ONLY", "only freelancers can set skills")
	case errors.Is(err, usecase.ErrTooManySkills):
		return Fail(c, fiber.StatusBadRequest, "SKILL_LIMIT_EXCEEDED", "max 20 skills per profile")
	case errors.Is(err, usecase.ErrSkillUnknown):
		return Fail(c, fiber.StatusBadRequest, "SKILL_UNKNOWN", "skill id not in the active catalog")
	case errors.Is(err, usecase.ErrReviewNotEligible):
		return Fail(c, fiber.StatusForbidden, "REVIEW_NOT_ELIGIBLE", "no completed escrow between you and this party")
	case errors.Is(err, usecase.ErrReviewAlreadySubmitted):
		return Fail(c, fiber.StatusConflict, "REVIEW_ALREADY_SUBMITTED", "you already reviewed this transaction")
	case errors.Is(err, usecase.ErrReviewWindowClosed):
		return Fail(c, fiber.StatusGone, "REVIEW_WINDOW_CLOSED", "the review window for this transaction has closed")
	case errors.Is(err, usecase.ErrKYCRateLimited):
		return Fail(c, fiber.StatusTooManyRequests, "KYC_RATE_LIMITED", "max 3 submissions per 24h")
	case errors.Is(err, usecase.ErrKYCBadDocType):
		return Fail(c, fiber.StatusBadRequest, "KYC_BAD_DOC_TYPE", "doc_type must be cccd, cmnd or passport")
	case errors.Is(err, usecase.ErrKYCNotFound):
		return Fail(c, fiber.StatusNotFound, "KYC_NOT_FOUND", "no kyc submission")
	case errors.Is(err, usecase.ErrValidation):
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", err.Error())
	case errors.Is(err, imaging.ErrUnsupportedImage):
		return Fail(c, fiber.StatusBadRequest, "IMAGE_INVALID", "only real JPEG/PNG/WebP files are accepted")
	case errors.Is(err, imaging.ErrImageTooLarge):
		return Fail(c, fiber.StatusBadRequest, "IMAGE_TOO_LARGE", "max 5MB and 8000px per side")
	default:
		return Fail(c, fiber.StatusInternalServerError, "INTERNAL_ERROR", "unexpected error")
	}
}

// stub answers 501 until the owning phase ships the real handler.
func (h *ProfileHandler) stub(feature string, phase int) fiber.Handler {
	return func(c *fiber.Ctx) error {
		return Fail(c, fiber.StatusNotImplemented, "NOT_IMPLEMENTED",
			feature+" chưa mở — sẽ có ở Phase "+strconv.Itoa(phase))
	}
}
