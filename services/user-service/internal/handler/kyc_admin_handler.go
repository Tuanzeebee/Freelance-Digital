package handler

import (
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/middleware"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/usecase"
)

// KYCAdminHandler is the reviewer queue (ADR-033). The reviewer always comes
// from the access token, never from the request.
type KYCAdminHandler struct {
	kyc *usecase.KYCUsecase
}

// NewKYCAdminHandler constructs a KYCAdminHandler.
func NewKYCAdminHandler(kyc *usecase.KYCUsecase) *KYCAdminHandler {
	return &KYCAdminHandler{kyc: kyc}
}

// Register wires /admin/kyc. guards must authenticate and check the review permission.
func (h *KYCAdminHandler) Register(r fiber.Router, guards ...fiber.Handler) {
	g := r.Group("/admin/kyc", guards...)
	g.Get("", h.queue)
	g.Get("/:id/image", h.image)
	g.Post("/:id/review", h.review)
}

// RegisterHandoff wires the phone link of the selfie step. It has no account:
// the token in the path is the only credential, and it can only upload one selfie.
func (h *KYCAdminHandler) RegisterHandoff(r fiber.Router, rl func(RouteLimit) fiber.Handler) {
	limit := rl(RouteLimit{"kyc-handoff", 30, 15 * time.Minute})
	r.Get("/kyc/handoff/:token", limit, h.handoffState)
	r.Post("/kyc/handoff/:token/selfie", limit, h.handoffSelfie)
}

func (h *KYCAdminHandler) handoffState(c *fiber.Ctx) error {
	state, err := h.kyc.HandoffState(c.Context(), c.Params("token"))
	if err != nil {
		return mapProfileError(c, err)
	}
	return OK(c, state)
}

func (h *KYCAdminHandler) handoffSelfie(c *fiber.Ctx) error {
	photo, failed := kycPhoto(c, "selfie")
	if failed {
		return nil
	}
	if err := h.kyc.UploadHandoffSelfie(c.Context(), c.Params("token"), photo); err != nil {
		return mapProfileError(c, err)
	}
	return OK(c, fiber.Map{"captured": true})
}

func (h *KYCAdminHandler) queue(c *fiber.Ctx) error {
	items, err := h.kyc.ListPending(c.Context(), c.QueryInt("limit", 20), c.QueryInt("offset", 0))
	if err != nil {
		return mapProfileError(c, err)
	}
	return OK(c, fiber.Map{"pending": items})
}

type kycReviewRequest struct {
	Approved     bool   `json:"approved"`
	FullName     string `json:"full_name"`
	DocExpiresOn string `json:"doc_expires_on"`
	DocNumber    string `json:"doc_number"`
	OldDocNumber string `json:"old_doc_number"`
	// ChecksConfirmed: the reviewer ticked the face, document and code checks.
	ChecksConfirmed bool   `json:"checks_confirmed"`
	RejectCode      string `json:"reject_code"`
	Reason          string `json:"reason"`
}

func (h *KYCAdminHandler) review(c *fiber.Ctx) error {
	reviewer, ok := middleware.AccountIDFromContext(c)
	if !ok {
		return Fail(c, fiber.StatusUnauthorized, "UNAUTHORIZED", "missing account context")
	}
	id, err := uuid.Parse(c.Params("id"))
	if err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "bad submission id")
	}
	var req kycReviewRequest
	if err := c.BodyParser(&req); err != nil {
		return Fail(c, fiber.StatusBadRequest, "INVALID_BODY", "malformed JSON")
	}
	sub, err := h.kyc.Review(c.Context(), usecase.ReviewInput{
		SubmissionID: id, ReviewedBy: reviewer, Approved: req.Approved,
		FullName: req.FullName, DocExpiresOn: req.DocExpiresOn,
		DocNumber: req.DocNumber, OldDocNumber: req.OldDocNumber, ChecksConfirmed: req.ChecksConfirmed,
		RejectCode: req.RejectCode, Reason: req.Reason,
	})
	if err != nil {
		return mapProfileError(c, err)
	}
	return OK(c, fiber.Map{"submission_id": sub.ID, "status": sub.Status})
}

func (h *KYCAdminHandler) image(c *fiber.Ctx) error {
	reviewer, ok := middleware.AccountIDFromContext(c)
	if !ok {
		return Fail(c, fiber.StatusUnauthorized, "UNAUTHORIZED", "missing account context")
	}
	id, err := uuid.Parse(c.Params("id"))
	if err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "bad submission id")
	}
	img, err := h.kyc.AdminImage(c.Context(), id, c.Query("side", "front"), reviewer.String())
	if err != nil {
		return mapProfileError(c, err)
	}
	c.Set(fiber.HeaderContentType, "image/jpeg")
	c.Set(fiber.HeaderCacheControl, "no-store") // PII: never cache
	return c.Send(img)
}
