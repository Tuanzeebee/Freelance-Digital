package handler

import (
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
)

// Envelope is the API response shape mandated by CLAUDE.md:
//
//	{ "success": bool, "data": ..., "error": ..., "meta": { timestamp, request_id } }
type Envelope struct {
	Success bool        `json:"success"`
	Data    any         `json:"data,omitempty"`
	Error   *ErrorBlock `json:"error,omitempty"`
	Meta    MetaBlock   `json:"meta"`
}

// ErrorBlock is the structured error payload.
type ErrorBlock struct {
	Code    string `json:"code"`
	Message string `json:"message"`
}

// MetaBlock carries request-scoped metadata clients can use for log correlation.
type MetaBlock struct {
	Timestamp time.Time `json:"timestamp"`
	RequestID string    `json:"request_id"`
}

func requestID(c *fiber.Ctx) string {
	if id := c.Get("X-Request-Id"); id != "" {
		return id
	}
	if id, ok := c.Locals("request_id").(string); ok && id != "" {
		return id
	}
	return uuid.NewString()
}

// OK responds 200 with a success envelope wrapping data.
func OK(c *fiber.Ctx, data any) error {
	return c.Status(fiber.StatusOK).JSON(Envelope{
		Success: true,
		Data:    data,
		Meta:    MetaBlock{Timestamp: time.Now().UTC(), RequestID: requestID(c)},
	})
}

// Created responds 201 with a success envelope wrapping data.
func Created(c *fiber.Ctx, data any) error {
	return c.Status(fiber.StatusCreated).JSON(Envelope{
		Success: true,
		Data:    data,
		Meta:    MetaBlock{Timestamp: time.Now().UTC(), RequestID: requestID(c)},
	})
}

// Accepted responds 202 — used by async flows (register, resend-otp,
// forgot-password) whose outcome is intentionally opaque to the caller.
func Accepted(c *fiber.Ctx, data any) error {
	return c.Status(fiber.StatusAccepted).JSON(Envelope{
		Success: true,
		Data:    data,
		Meta:    MetaBlock{Timestamp: time.Now().UTC(), RequestID: requestID(c)},
	})
}

// Fail responds with the given HTTP status + error envelope.
func Fail(c *fiber.Ctx, status int, code, message string) error {
	return c.Status(status).JSON(Envelope{
		Success: false,
		Error:   &ErrorBlock{Code: code, Message: message},
		Meta:    MetaBlock{Timestamp: time.Now().UTC(), RequestID: requestID(c)},
	})
}
