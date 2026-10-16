package handler

// Privy login endpoints (ADR-010). Kept on AuthHandler so the exchange shares
// deliverAuth (hybrid cookie/body refresh delivery) with the other login paths.

import (
	"time"

	"github.com/gofiber/fiber/v2"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/middleware"
)

type privyExchangeRequest struct {
	AccessToken   string `json:"access_token" validate:"required,max=8192"`
	IdentityToken string `json:"identity_token" validate:"required,max=8192"`
}

type privySyncRequest struct {
	IdentityToken string `json:"identity_token" validate:"required,max=8192"`
}

// parseBodyOK parses and validates the body; false means the 400 is already
// written and the handler must stop. parseBody alone cannot signal that: it
// returns Fail's error, which is nil once the response is written, so callers
// that only check err fall through into the usecase after a validation failure.
func parseBodyOK(c *fiber.Ctx, dst any) bool {
	return parseBody(c, dst) == nil && c.Response().StatusCode() != fiber.StatusBadRequest
}

func (h *AuthHandler) registerPrivyRoutes(g fiber.Router, requireAuth fiber.Handler, rl func(RouteLimit) fiber.Handler) {
	g.Post("/privy/exchange", rl(RouteLimit{"privy-exchange", 30, 15 * time.Minute}), h.privyExchange)
	g.Post("/privy/sync", requireAuth, h.privySync)
}

// privyExchange swaps verified Privy tokens for a Prova session, or an
// mfa_token when TOTP is on (same response shape as emailVerify).
func (h *AuthHandler) privyExchange(c *fiber.Ctx) error {
	var req privyExchangeRequest
	if !parseBodyOK(c, &req) {
		return nil
	}
	out, err := h.uc.PrivyExchange(c.Context(), req.AccessToken, req.IdentityToken, sessionMeta(c))
	if err != nil {
		return mapAuthError(c, err)
	}
	if out.MFARequired {
		return OK(c, fiber.Map{"mfa_required": true, "mfa_token": out.MFAToken})
	}
	return h.deliverAuth(c, out)
}

// privySync refreshes the linked-methods snapshot for the signed-in account.
func (h *AuthHandler) privySync(c *fiber.Ctx) error {
	accountID, ok := middleware.AccountIDFromContext(c)
	if !ok {
		return Fail(c, fiber.StatusUnauthorized, "UNAUTHORIZED", "missing account context")
	}
	var req privySyncRequest
	if !parseBodyOK(c, &req) {
		return nil
	}
	methods, err := h.uc.PrivySync(c.Context(), accountID, req.IdentityToken, sessionMeta(c))
	if err != nil {
		return mapAuthError(c, err)
	}
	if methods == nil {
		methods = []entity.LinkedMethod{} // render [] not null
	}
	return OK(c, fiber.Map{"linked_methods": methods})
}
