package handler

import (
	"errors"
	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/repository"
	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/usecase"
	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
	"log"
	"strconv"
)

func RegisterChat(app *fiber.App, auth fiber.Handler, uc *usecase.ChatUsecase) {
	api := app.Group("/api/v1/chat", auth, identified)
	api.Get("/users", func(c *fiber.Ctx) error {
		out, err := uc.Users(c.UserContext(), account(c), c.Query("q"))
		if err != nil {
			return chatFail(c, err)
		}
		return OK(c, out)
	})
	api.Get("/conversations", func(c *fiber.Ctx) error {
		out, err := uc.List(c.UserContext(), account(c))
		if err != nil {
			return chatFail(c, err)
		}
		return OK(c, out)
	})
	api.Post("/conversations", func(c *fiber.Ctx) error {
		var req struct {
			PeerID uuid.UUID `json:"peer_id"`
		}
		if err := c.BodyParser(&req); err != nil {
			return Fail(c, 400, "VALIDATION_ERROR", "invalid peer_id")
		}
		id, err := uc.Open(c.UserContext(), account(c), req.PeerID)
		if err != nil {
			return chatFail(c, err)
		}
		return success(c, 201, fiber.Map{"id": id})
	})
	api.Use("/conversations/:id", func(c *fiber.Ctx) error {
		id, err := uuid.Parse(c.Params("id"))
		if err != nil {
			return Fail(c, 400, "VALIDATION_ERROR", "invalid conversation id")
		}
		c.Locals("chatID", id)
		return c.Next()
	})
	api.Get("/conversations/:id/messages", func(c *fiber.Ctx) error {
		before, err := strconv.ParseInt(c.Query("before", "0"), 10, 64)
		if err != nil {
			return Fail(c, 400, "VALIDATION_ERROR", "invalid cursor")
		}
		out, err := uc.History(c.UserContext(), account(c), c.Locals("chatID").(uuid.UUID), before)
		if err != nil {
			return chatFail(c, err)
		}
		return OK(c, out)
	})
	api.Get("/conversations/:id", func(c *fiber.Ctx) error {
		out, err := uc.Conversation(c.UserContext(), account(c), c.Locals("chatID").(uuid.UUID))
		if err != nil {
			return chatFail(c, err)
		}
		return OK(c, out)
	})
	api.Post("/conversations/:id/messages", func(c *fiber.Ctx) error {
		var req struct {
			ClientID uuid.UUID `json:"client_id"`
			Body     string    `json:"body"`
		}
		if err := c.BodyParser(&req); err != nil {
			return Fail(c, 400, "VALIDATION_ERROR", "invalid message")
		}
		out, err := uc.Send(c.UserContext(), account(c), c.Locals("chatID").(uuid.UUID), req.ClientID, req.Body)
		if err != nil {
			return chatFail(c, err)
		}
		return success(c, 201, out)
	})
	api.Post("/conversations/:id/read", func(c *fiber.Ctx) error {
		var req struct {
			Sequence int64 `json:"sequence"`
		}
		if err := c.BodyParser(&req); err != nil {
			return Fail(c, 400, "VALIDATION_ERROR", "invalid sequence")
		}
		if err := uc.Read(c.UserContext(), account(c), c.Locals("chatID").(uuid.UUID), req.Sequence); err != nil {
			return chatFail(c, err)
		}
		return OK(c, fiber.Map{"updated": true})
	})
}
func chatFail(c *fiber.Ctx, err error) error {
	switch {
	case errors.Is(err, usecase.ErrValidation):
		return Fail(c, 400, "VALIDATION_ERROR", "invalid chat input")
	case errors.Is(err, repository.ErrNotFound):
		return Fail(c, 404, "NOT_FOUND", "conversation or user not found")
	case errors.Is(err, repository.ErrChatConflict):
		return Fail(c, 409, "CONFLICT", "client_id already used")
	default:
		log.Printf("handler.chat: %v", err)
		return Fail(c, 500, "INTERNAL_ERROR", "chat request failed")
	}
}
