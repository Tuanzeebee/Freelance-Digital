package handler

// 2FA endpoints (01_AUTH_WALLET.md §4, auth-9): the mfa_token exchange plus
// TOTP setup / confirm / disable.

import (
	"time"

	"github.com/gofiber/fiber/v2"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/middleware"
)

type mfaVerifyRequest struct {
	MFAToken string `json:"mfa_token" validate:"required"`
	Code     string `json:"code" validate:"required,min=6,max=20"`
}

type totpCodeRequest struct {
	Code string `json:"code" validate:"required,min=6,max=20"`
}

func (h *AuthHandler) registerMFARoutes(g fiber.Router, requireAuth fiber.Handler, rl func(RouteLimit) fiber.Handler) {
	// §7 has no per-IP row for /mfa/verify — the per-account 5/15m limit
	// (enforced in the usecase, exceeding locks the account) is the control.
	// A generous IP limit still fences off scripted abuse.
	g.Post("/mfa/verify", rl(RouteLimit{"mfa-verify", 30, 15 * time.Minute}), h.mfaVerify)
	g.Post("/2fa/setup", requireAuth, h.totpSetup)
	g.Post("/2fa/confirm", requireAuth, h.totpConfirm)
	g.Delete("/2fa", requireAuth, h.totpDisable)
}

func (h *AuthHandler) mfaVerify(c *fiber.Ctx) error {
	var req mfaVerifyRequest
	if err := parseBody(c, &req); err != nil {
		return err
	}
	out, err := h.uc.MFAVerify(c.Context(), req.MFAToken, req.Code, sessionMeta(c))
	if err != nil {
		return mapAuthError(c, err)
	}
	return h.deliverAuth(c, out)
}

func (h *AuthHandler) totpSetup(c *fiber.Ctx) error {
	accountID, ok := middleware.AccountIDFromContext(c)
	if !ok {
		return Fail(c, fiber.StatusUnauthorized, "UNAUTHORIZED", "missing account context")
	}
	otpauthURL, qr, err := h.uc.TOTPSetup(c.Context(), accountID)
	if err != nil {
		return mapAuthError(c, err)
	}
	return OK(c, fiber.Map{
		"otpauth_url":   otpauthURL,
		"qr_png_base64": qr,
	})
}

func (h *AuthHandler) totpConfirm(c *fiber.Ctx) error {
	accountID, ok := middleware.AccountIDFromContext(c)
	if !ok {
		return Fail(c, fiber.StatusUnauthorized, "UNAUTHORIZED", "missing account context")
	}
	var req totpCodeRequest
	if err := parseBody(c, &req); err != nil {
		return err
	}
	recoveryCodes, err := h.uc.TOTPConfirm(c.Context(), accountID, req.Code)
	if err != nil {
		return mapAuthError(c, err)
	}
	// §4: recovery codes are shown exactly once — clients must store them now.
	return OK(c, fiber.Map{
		"enabled":        true,
		"recovery_codes": recoveryCodes,
	})
}

func (h *AuthHandler) totpDisable(c *fiber.Ctx) error {
	accountID, ok := middleware.AccountIDFromContext(c)
	if !ok {
		return Fail(c, fiber.StatusUnauthorized, "UNAUTHORIZED", "missing account context")
	}
	var req totpCodeRequest
	if err := parseBody(c, &req); err != nil {
		return err
	}
	if err := h.uc.TOTPDisable(c.Context(), accountID, req.Code, sessionMeta(c)); err != nil {
		return mapAuthError(c, err)
	}
	return OK(c, fiber.Map{"disabled": true})
}
