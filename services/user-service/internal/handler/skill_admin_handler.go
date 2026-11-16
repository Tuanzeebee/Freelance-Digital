package handler

// Admin review of skill proposals (ADR-049). main.go guards the group with requireAuth +
// RequirePermission("SKILL_CATALOG_MANAGE_ALL"), which also writes the audit log.

import (
	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/middleware"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/usecase"
)

type SkillAdminHandler struct {
	uc *usecase.ProfileUsecase
}

func NewSkillAdminHandler(uc *usecase.ProfileUsecase) *SkillAdminHandler {
	return &SkillAdminHandler{uc: uc}
}

func (h *SkillAdminHandler) Register(r fiber.Router, guards ...fiber.Handler) {
	g := r.Group("/admin/skills", guards...)
	g.Get("/proposals", h.queue)
	g.Post("/:id/review", h.review)
}

func (h *SkillAdminHandler) queue(c *fiber.Ctx) error {
	items, err := h.uc.SkillProposals(c.Context(), c.QueryInt("limit", 50))
	if err != nil {
		return mapProfileError(c, err)
	}
	return OK(c, fiber.Map{"pending": items})
}

type skillReviewRequest struct {
	Action    string     `json:"action"`
	MergeInto *uuid.UUID `json:"merge_into"`
	Name      string     `json:"name"`
	Category  string     `json:"category"`
}

func (h *SkillAdminHandler) review(c *fiber.Ctx) error {
	reviewer, ok := middleware.AccountIDFromContext(c)
	if !ok {
		return Fail(c, fiber.StatusUnauthorized, "UNAUTHORIZED", "missing account context")
	}
	id, err := uuid.Parse(c.Params("id"))
	if err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "bad skill id")
	}
	var req skillReviewRequest
	if err := c.BodyParser(&req); err != nil {
		return Fail(c, fiber.StatusBadRequest, "INVALID_BODY", "malformed JSON")
	}
	if err := h.uc.ReviewSkill(c.Context(), reviewer, id, usecase.SkillReview{Action: req.Action, MergeInto: req.MergeInto, Name: req.Name, Category: req.Category}); err != nil {
		return mapProfileError(c, err)
	}
	status := "approved"
	if req.Action != "approve" {
		status = "rejected"
	}
	return OK(c, fiber.Map{"id": id, "status": status})
}
