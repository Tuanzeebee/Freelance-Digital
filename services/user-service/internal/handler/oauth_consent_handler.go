package handler

import (
	"errors"
	"log"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/middleware"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/oauthsrv"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/usecase"
)

// OAuthConsentHandler serves the consent and connected-apps API (web token only) and
// RFC 7591 registration (public, rate limited per IP). ADR-060.
type OAuthConsentHandler struct {
	uc  *usecase.OAuthConsentUsecase
	reg *oauthsrv.Registrar
}

// NewOAuthConsentHandler wires the handler.
func NewOAuthConsentHandler(uc *usecase.OAuthConsentUsecase, reg *oauthsrv.Registrar) *OAuthConsentHandler {
	return &OAuthConsentHandler{uc: uc, reg: reg}
}

// Register mounts the API routes under /api/v1 and registration at the issuer root.
// requireAuth only accepts web tokens (aud fdasmart-api), so an MCP token cannot approve
// its own consent or list connected apps.
func (h *OAuthConsentHandler) Register(root, api fiber.Router, requireAuth fiber.Handler, rl func(RouteLimit) fiber.Handler) {
	root.Post(oauthsrv.PathRegister, rl(RouteLimit{"oauth-register", 10, time.Hour}), h.register)
	api.Get("/oauth/consent/:id", requireAuth, rl(RouteLimit{"oauth-consent", 60, time.Minute}), h.view)
	api.Post("/oauth/consent/:id", requireAuth, rl(RouteLimit{"oauth-consent", 60, time.Minute}), h.decide)
	api.Get("/me/connected-apps", requireAuth, h.apps)
	api.Delete("/me/connected-apps/:grant_id", requireAuth, rl(RouteLimit{"oauth-revoke", 60, time.Minute}), h.revoke)
}

func (h *OAuthConsentHandler) register(c *fiber.Ctx) error {
	var req oauthsrv.RegisterRequest
	if err := c.BodyParser(&req); err != nil {
		return rfcError(c, "invalid_client_metadata", "body must be a JSON object")
	}
	resp, err := h.reg.Register(c.Context(), req, c.IP())
	if errors.Is(err, oauthsrv.ErrInvalidClientMetadata) {
		return rfcError(c, invalidCode(req), err.Error())
	}
	if err != nil {
		log.Printf("oauth register: %v", err)
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "server_error"})
	}
	c.Set(fiber.HeaderCacheControl, "no-store")
	return c.Status(fiber.StatusCreated).JSON(resp)
}

// invalidCode picks RFC 7591's specific code for bad redirect URIs.
func invalidCode(req oauthsrv.RegisterRequest) string {
	for _, u := range req.RedirectURIs {
		if oauthsrv.ValidateRedirectURI(u) != nil {
			return "invalid_redirect_uri"
		}
	}
	if len(req.RedirectURIs) == 0 || len(req.RedirectURIs) > oauthsrv.MaxRedirectURIs {
		return "invalid_redirect_uri"
	}
	return "invalid_client_metadata"
}

func rfcError(c *fiber.Ctx, code, desc string) error {
	return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": code, "error_description": desc})
}

func (h *OAuthConsentHandler) view(c *fiber.Ctx) error {
	acct, ok := middleware.AccountIDFromContext(c)
	if !ok {
		return Fail(c, fiber.StatusUnauthorized, "UNAUTHORIZED", "sign in first")
	}
	v, err := h.uc.View(c.Context(), acct, c.Params("id"))
	if err != nil {
		return consentFail(c, err)
	}
	return OK(c, v)
}

func (h *OAuthConsentHandler) decide(c *fiber.Ctx) error {
	acct, ok := middleware.AccountIDFromContext(c)
	if !ok {
		return Fail(c, fiber.StatusUnauthorized, "UNAUTHORIZED", "sign in first")
	}
	var d usecase.ConsentDecision
	if err := c.BodyParser(&d); err != nil {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "body must be a JSON object")
	}
	redirect, err := h.uc.Decide(c.Context(), acct, c.Params("id"), d, sessionMeta(c))
	if err != nil {
		return consentFail(c, err)
	}
	return OK(c, fiber.Map{"redirect_url": redirect})
}

func (h *OAuthConsentHandler) apps(c *fiber.Ctx) error {
	acct, ok := middleware.AccountIDFromContext(c)
	if !ok {
		return Fail(c, fiber.StatusUnauthorized, "UNAUTHORIZED", "sign in first")
	}
	apps, err := h.uc.Apps(c.Context(), acct)
	if err != nil {
		return consentFail(c, err)
	}
	return OK(c, apps)
}

func (h *OAuthConsentHandler) revoke(c *fiber.Ctx) error {
	acct, ok := middleware.AccountIDFromContext(c)
	if !ok {
		return Fail(c, fiber.StatusUnauthorized, "UNAUTHORIZED", "sign in first")
	}
	id, err := uuid.Parse(c.Params("grant_id"))
	if err != nil {
		return Fail(c, fiber.StatusNotFound, "NOT_FOUND", usecase.ErrConnectedAppNotFound.Error())
	}
	if err := h.uc.RevokeApp(c.Context(), acct, id); err != nil {
		return consentFail(c, err)
	}
	return OK(c, fiber.Map{"revoked": true})
}

func consentFail(c *fiber.Ctx, err error) error {
	switch {
	case errors.Is(err, usecase.ErrConsentNotFound):
		return Fail(c, fiber.StatusNotFound, "CONSENT_NOT_FOUND", err.Error())
	case errors.Is(err, usecase.ErrConnectedAppNotFound):
		return Fail(c, fiber.StatusNotFound, "NOT_FOUND", err.Error())
	case errors.Is(err, usecase.ErrConsentDone):
		return Fail(c, fiber.StatusConflict, "CONSENT_ALREADY_DECIDED", err.Error())
	case errors.Is(err, usecase.ErrConsentScopes):
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", err.Error())
	case errors.Is(err, usecase.ErrConsentAccount):
		return Fail(c, fiber.StatusForbidden, "ACCOUNT_NOT_ALLOWED", err.Error())
	case errors.Is(err, usecase.ErrConsentStaff):
		return Fail(c, fiber.StatusForbidden, "STAFF_ACCOUNT_NOT_ALLOWED", err.Error())
	case errors.Is(err, usecase.ErrMFAStepUpRequired):
		return Fail(c, fiber.StatusForbidden, "MFA_STEP_UP_REQUIRED", err.Error())
	case errors.Is(err, usecase.ErrMFACodeInvalid):
		return Fail(c, fiber.StatusBadRequest, "MFA_CODE_INVALID", err.Error())
	case errors.Is(err, usecase.ErrAccountLocked):
		return Fail(c, fiber.StatusLocked, "ACCOUNT_LOCKED", err.Error())
	}
	log.Printf("oauth consent: %v", err)
	return Fail(c, fiber.StatusInternalServerError, "INTERNAL_ERROR", "something went wrong")
}
