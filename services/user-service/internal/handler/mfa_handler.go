package handler

// 2FA endpoints (01_AUTH_WALLET.md §4, auth-9): the mfa_token exchange plus
// TOTP setup / confirm / disable.

import (
	"errors"
	"time"

	"github.com/gofiber/fiber/v2"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/middleware"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/usecase"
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
	g.Get("/2fa", requireAuth, rl(RouteLimit{"2fa-status", 120, 15 * time.Minute}), h.totpStatus)
	g.Post("/2fa/setup", requireAuth, rl(RouteLimit{"2fa-setup", 20, 15 * time.Minute}), h.totpSetup)
	g.Post("/2fa/confirm", requireAuth, rl(RouteLimit{"2fa-confirm", 20, 15 * time.Minute}), h.totpConfirm)
	// Step-up routes: the usecase's per-account limit locks the account past 5 wrong codes.
	g.Delete("/2fa", requireAuth, rl(RouteLimit{"2fa-disable", 10, 15 * time.Minute}), h.totpDisable)
	g.Post("/2fa/recovery-codes", requireAuth, rl(RouteLimit{"2fa-recovery", 10, 15 * time.Minute}), h.totpRegenerateRecovery)
}

// mapSecondFactorError is for signed-in callers: a wrong code is 400, not the
// 401 of /auth/mfa/verify. A 401 makes clients refresh and resend, which would
// spend two of the five attempts on one mistake.
func mapSecondFactorError(c *fiber.Ctx, err error) error {
	if errors.Is(err, usecase.ErrMFACodeInvalid) {
		return Fail(c, fiber.StatusBadRequest, "MFA_INVALID_CODE", "mã 2FA không đúng")
	}
	return mapAuthError(c, err)
}

func (h *AuthHandler) mfaVerify(c *fiber.Ctx) error {
	var req mfaVerifyRequest
	if !parseBody(c, &req) {
		return nil
	}
	out, err := h.uc.MFAVerify(c.Context(), req.MFAToken, req.Code, sessionMeta(c))
	if err != nil {
		return mapAuthError(c, err)
	}
	return h.deliverAuth(c, out)
}

func (h *AuthHandler) totpStatus(c *fiber.Ctx) error {
	accountID, ok := middleware.AccountIDFromContext(c)
	if !ok {
		return Fail(c, fiber.StatusUnauthorized, "UNAUTHORIZED", "missing account context")
	}
	status, err := h.uc.GetTOTPStatus(c.Context(), accountID)
	if err != nil {
		return mapAuthError(c, err)
	}
	return OK(c, status)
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
	if !parseBody(c, &req) {
		return nil
	}
	recoveryCodes, err := h.uc.TOTPConfirm(c.Context(), accountID, req.Code)
	if err != nil {
		return mapSecondFactorError(c, err)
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
	if !parseBody(c, &req) {
		return nil
	}
	if err := h.uc.TOTPDisable(c.Context(), accountID, req.Code, h.refreshTokenFrom(c), sessionMeta(c)); err != nil {
		return mapSecondFactorError(c, err)
	}
	return OK(c, fiber.Map{"disabled": true})
}

func (h *AuthHandler) totpRegenerateRecovery(c *fiber.Ctx) error {
	accountID, ok := middleware.AccountIDFromContext(c)
	if !ok {
		return Fail(c, fiber.StatusUnauthorized, "UNAUTHORIZED", "missing account context")
	}
	var req totpCodeRequest
	if !parseBody(c, &req) {
		return nil
	}
	recoveryCodes, err := h.uc.RegenerateRecoveryCodes(c.Context(), accountID, req.Code, sessionMeta(c))
	if err != nil {
		return mapSecondFactorError(c, err)
	}
	// Same rule as confirm: shown exactly once.
	return OK(c, fiber.Map{"recovery_codes": recoveryCodes})
}
