package handler

import (
	"errors"
	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/entity"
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
		out, err := uc.List(c.UserContext(), account(c), c.Query("archived") == "true")
		if err != nil {
			return chatFail(c, err)
		}
		return OK(c, out)
	})
	api.Post("/conversations", func(c *fiber.Ctx) error {
		var req struct {
			PeerID  uuid.UUID              `json:"peer_id"`
			Context *entity.ChatContextRef `json:"context"`
		}
		if err := c.BodyParser(&req); err != nil {
			return Fail(c, 400, "VALIDATION_ERROR", "invalid peer_id")
		}
		if req.Context != nil {
			id, shared, err := uc.OpenAbout(c.UserContext(), account(c), req.PeerID, *req.Context)
			if err != nil {
				return chatFail(c, err)
			}
			return success(c, 201, fiber.Map{"id": id, "context": shared})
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
		var filter *entity.ChatContextRef
		if kind := c.Query("context_kind"); kind != "" || c.Query("context_id") != "" {
			id, err := uuid.Parse(c.Query("context_id"))
			if err != nil {
				return Fail(c, 400, "VALIDATION_ERROR", "invalid context")
			}
			filter = &entity.ChatContextRef{Kind: kind, ID: id}
		}
		out, err := uc.History(c.UserContext(), account(c), chatID(c), before, filter)
		if err != nil {
			return chatFail(c, err)
		}
		return OK(c, out)
	})
	api.Get("/conversations/:id/contexts", func(c *fiber.Ctx) error {
		out, err := uc.Contexts(c.UserContext(), account(c), chatID(c))
		if err != nil {
			return chatFail(c, err)
		}
		return OK(c, out)
	})
	api.Get("/conversations/:id", func(c *fiber.Ctx) error {
		out, err := uc.Conversation(c.UserContext(), account(c), chatID(c))
		if err != nil {
			return chatFail(c, err)
		}
		return OK(c, out)
	})
	api.Post("/conversations/:id/messages", func(c *fiber.Ctx) error {
		var req struct {
			ClientID uuid.UUID              `json:"client_id"`
			Body     string                 `json:"body"`
			Context  *entity.ChatContextRef `json:"context"`
			AttachmentID *uuid.UUID `json:"attachment_id"`
		}
		if err := c.BodyParser(&req); err != nil {
			return Fail(c, 400, "VALIDATION_ERROR", "invalid message")
		}
		out, err := uc.Send(c.UserContext(), account(c), chatID(c), req.ClientID, req.Body, req.Context, req.AttachmentID)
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
		if err := uc.Read(c.UserContext(), account(c), chatID(c), req.Sequence); err != nil {
			return chatFail(c, err)
		}
		return OK(c, fiber.Map{"updated": true})
	})
	api.Post("/conversations/:id/archive", func(c *fiber.Ctx) error {
		var req struct {
			Archived *bool `json:"archived"`
		}
		if err := c.BodyParser(&req); err != nil || req.Archived == nil {
			return Fail(c, 400, "VALIDATION_ERROR", "archived must be a boolean")
		}
		if err := uc.Archive(c.UserContext(), account(c), chatID(c), *req.Archived); err != nil {
			return chatFail(c, err)
		}
		return OK(c, fiber.Map{"archived": *req.Archived})
	})
	registerChatAttachments(api, uc)
	registerChatCalls(api, uc)
	registerChatSafety(api, uc)
	api.Post("/conversations/:id/typing", func(c *fiber.Ctx) error {
		if err := uc.Typing(c.UserContext(), account(c), chatID(c)); err != nil {
			return chatFail(c, err)
		}
		return success(c, 202, fiber.Map{"accepted": true})
	})
}
func chatID(c *fiber.Ctx) uuid.UUID { return c.Locals("chatID").(uuid.UUID) }
func chatFail(c *fiber.Ctx, err error) error {
	switch {
	case errors.Is(err, usecase.ErrValidation):
		return Fail(c, 400, "VALIDATION_ERROR", "invalid chat input")
	case errors.Is(err, repository.ErrNotFound), errors.Is(err, usecase.ErrNotFound):
		return Fail(c, 404, "NOT_FOUND", "conversation or user not found")
	case errors.Is(err, usecase.ErrChatBlocked):
		return Fail(c, 403, "CHAT_BLOCKED", "messages cannot be sent in this conversation")
	case errors.Is(err, usecase.ErrReportLimit):
		return Fail(c, 429, "RATE_LIMITED", "too many reports today")
	case errors.Is(err, usecase.ErrCallsOff):
		return Fail(c, 503, "CALLS_UNAVAILABLE", "calls are temporarily unavailable")
	case errors.Is(err, repository.ErrCallOver):
		return Fail(c, 409, "CALL_OVER", "the call has already ended")
	case errors.Is(err, usecase.ErrAttachmentsOff):
		return Fail(c, 503, "ATTACHMENTS_UNAVAILABLE", "file sharing is temporarily unavailable, try again")
	case errors.Is(err, usecase.ErrUploadMismatch):
		return Fail(c, 409, "UPLOAD_MISMATCH", "the uploaded file does not match what was declared")
	case errors.Is(err, usecase.ErrAttachmentRejected):
		return Fail(c, 400, "ATTACHMENT_REJECTED", "the file was rejected by the safety check")
	case errors.Is(err, repository.ErrChatConflict):
		return Fail(c, 409, "CONFLICT", "client_id already used")
	default:
		log.Printf("handler.chat: %v", err)
		return Fail(c, 500, "INTERNAL_ERROR", "chat request failed")
	}
}
