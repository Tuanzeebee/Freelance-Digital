package handler

import (
	"time"

	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/usecase"
	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
)

// registerChatCalls adds call signalling (ADR-034). Media never passes through here.
func registerChatCalls(api fiber.Router, uc *usecase.ChatUsecase) {
	api.Get("/calls/ice-servers", func(c *fiber.Ctx) error {
		servers, ttl, err := uc.ICEServers(account(c), time.Now())
		if err != nil {
			return chatFail(c, err)
		}
		c.Set(fiber.HeaderCacheControl, "private, no-store") // carries short-lived TURN credentials
		return OK(c, fiber.Map{"ice_servers": servers, "ttl_seconds": int(ttl.Seconds())})
	})
	api.Post("/conversations/:id/calls", func(c *fiber.Ctx) error {
		var req struct {
			Media string `json:"media"`
			SDP   string `json:"sdp"`
		}
		if err := c.BodyParser(&req); err != nil {
			return Fail(c, 400, "VALIDATION_ERROR", "invalid call")
		}
		out, err := uc.StartCall(c.UserContext(), account(c), chatID(c), req.Media, req.SDP)
		if err != nil {
			return chatFail(c, err)
		}
		return success(c, 201, out)
	})
	api.Post("/conversations/:id/calls/:cid/answer", func(c *fiber.Ctx) error {
		cid, err := uuid.Parse(c.Params("cid"))
		if err != nil {
			return Fail(c, 400, "VALIDATION_ERROR", "invalid call id")
		}
		var req struct {
			SDP string `json:"sdp"`
		}
		if err := c.BodyParser(&req); err != nil {
			return Fail(c, 400, "VALIDATION_ERROR", "invalid answer")
		}
		out, err := uc.AnswerCall(c.UserContext(), account(c), chatID(c), cid, req.SDP)
		if err != nil {
			return chatFail(c, err)
		}
		return OK(c, out)
	})
	api.Post("/conversations/:id/calls/:cid/end", func(c *fiber.Ctx) error {
		cid, err := uuid.Parse(c.Params("cid"))
		if err != nil {
			return Fail(c, 400, "VALIDATION_ERROR", "invalid call id")
		}
		out, err := uc.EndCall(c.UserContext(), account(c), chatID(c), cid)
		if err != nil {
			return chatFail(c, err)
		}
		return OK(c, out)
	})
}
