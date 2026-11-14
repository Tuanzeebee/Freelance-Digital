package handler

import (
	"errors"
	"strconv"

	"github.com/gofiber/fiber/v2"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"

	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/usecase"
)

func (h *Handler) setRenew(c *fiber.Ctx) error {
	ident, _ := goauth.IdentityFromContext(c)
	var b struct {
		Renew *bool `json:"renew"`
	}
	if err := c.BodyParser(&b); err != nil || b.Renew == nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "renew (boolean) is required")
	}
	if err := h.Subs.SetRenew(c.Context(), ident.AccountID, *b.Renew); err != nil {
		return failSub(c, "set renew", err)
	}
	return OK(c, fiber.Map{"renew": *b.Renew})
}

func (h *Handler) history(c *fiber.Ctx) error {
	ident, _ := goauth.IdentityFromContext(c)
	var before int64
	if v := c.Query("cursor"); v != "" {
		n, err := strconv.ParseInt(v, 10, 64)
		if err != nil || n <= 0 {
			return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid cursor")
		}
		before = n
	}
	items, next, err := h.Subs.History(c.Context(), ident.AccountID, before)
	if err != nil {
		return internal(c, "history", err)
	}
	var cursor any // null on the last page
	if next > 0 {
		cursor = strconv.FormatInt(next, 10)
	}
	return OK(c, fiber.Map{"items": items, "next_cursor": cursor})
}

// requireAdmin lets only the ADMIN role through (the gateway signs the roles).
func requireAdmin(c *fiber.Ctx) error {
	ident, _ := goauth.IdentityFromContext(c)
	for _, r := range ident.Roles {
		if r == "ADMIN" {
			return c.Next()
		}
	}
	return Fail(c, fiber.StatusForbidden, "FORBIDDEN", "admin only")
}

func (h *Handler) mismatches(c *fiber.Ctx) error {
	items, err := h.Subs.Mismatches(c.Context())
	if err != nil {
		return internal(c, "mismatches", err)
	}
	return OK(c, fiber.Map{"items": items})
}

func (h *Handler) resolveMismatch(c *fiber.Ctx) error {
	ident, _ := goauth.IdentityFromContext(c)
	id, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil || id <= 0 {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid mismatch id")
	}
	var b struct {
		Note string `json:"note"`
	}
	if err := c.BodyParser(&b); err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid JSON body")
	}
	if err := h.Subs.ResolveMismatch(c.Context(), ident.AccountID, id, b.Note); err != nil {
		if errors.Is(err, usecase.ErrAlreadyResolved) {
			return Fail(c, fiber.StatusConflict, "ALREADY_RESOLVED", "this payment was already resolved")
		}
		return failSub(c, "resolve mismatch", err)
	}
	return OK(c, fiber.Map{"resolved": true})
}
