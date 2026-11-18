package handler

import (
	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/usecase"
	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
)

// registerChatSafety adds blocking and reporting (ADR-055).
func registerChatSafety(api fiber.Router, uc *usecase.ChatUsecase) {
	target := func(c *fiber.Ctx) (uuid.UUID, error) { return uuid.Parse(c.Params("accountId")) }
	api.Get("/blocks", func(c *fiber.Ctx) error {
		out, err := uc.Blocks(c.UserContext(), account(c))
		if err != nil {
			return chatFail(c, err)
		}
		return OK(c, out)
	})
	api.Put("/blocks/:accountId", func(c *fiber.Ctx) error {
		id, err := target(c)
		if err != nil {
			return Fail(c, 400, "VALIDATION_ERROR", "invalid account id")
		}
		if err := uc.Block(c.UserContext(), account(c), id); err != nil {
			return chatFail(c, err)
		}
		return OK(c, fiber.Map{"blocked": true})
	})
	api.Delete("/blocks/:accountId", func(c *fiber.Ctx) error {
		id, err := target(c)
		if err != nil {
			return Fail(c, 400, "VALIDATION_ERROR", "invalid account id")
		}
		if err := uc.Unblock(c.UserContext(), account(c), id); err != nil {
			return chatFail(c, err)
		}
		return OK(c, fiber.Map{"blocked": false})
	})
	api.Post("/reports", func(c *fiber.Ctx) error {
		var req struct {
			TargetKind string `json:"target_kind"`
			TargetID   string `json:"target_id"`
			Reason     string `json:"reason"`
			Note       string `json:"note"`
		}
		if err := c.BodyParser(&req); err != nil {
			return Fail(c, 400, "VALIDATION_ERROR", "invalid report")
		}
		id, created, err := uc.Report(c.UserContext(), account(c), usecase.ReportInput{
			TargetKind: req.TargetKind, TargetID: req.TargetID, Reason: req.Reason, Note: req.Note,
		})
		if err != nil {
			return chatFail(c, err)
		}
		if created {
			return success(c, 201, fiber.Map{"report_id": id})
		}
		return OK(c, fiber.Map{"report_id": id})
	})
}
