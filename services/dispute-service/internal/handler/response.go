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

// ErrorBlock is the structured error payload. Details carries machine-readable
// evidence (e.g. the conflicting asset on 409) — rejections are never opaque.
type ErrorBlock struct {
	Code    string `json:"code"`
	Message string `json:"message"`
	Details any    `json:"details,omitempty"`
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

func success(c *fiber.Ctx, status int, data any) error {
	return c.Status(status).JSON(Envelope{
		Success: true,
		Data:    data,
		Meta:    MetaBlock{Timestamp: time.Now().UTC(), RequestID: requestID(c)},
	})
}

// OK responds 200 with a success envelope wrapping data.
func OK(c *fiber.Ctx, data any) error {
	return success(c, fiber.StatusOK, data)
}

// Created responds 201 with a success envelope wrapping data.
func Created(c *fiber.Ctx, data any) error {
	return success(c, fiber.StatusCreated, data)
}

// Accepted responds 202: taken, but waiting on something (a guest's email).
func Accepted(c *fiber.Ctx, data any) error {
	return success(c, fiber.StatusAccepted, data)
}

// Fail responds with the given HTTP status + error envelope.
func Fail(c *fiber.Ctx, status int, code, message string) error {
	return FailWithDetails(c, status, code, message, nil)
}

// FailWithDetails responds with an error envelope carrying evidence details.
func FailWithDetails(c *fiber.Ctx, status int, code, message string, details any) error {
	return c.Status(status).JSON(Envelope{
		Success: false,
		Error:   &ErrorBlock{Code: code, Message: message, Details: details},
		Meta:    MetaBlock{Timestamp: time.Now().UTC(), RequestID: requestID(c)},
	})
}
