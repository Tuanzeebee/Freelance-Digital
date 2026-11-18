package handler

// OAuth endpoints (01_AUTH_WALLET.md §4, auth-4; ADR-005). :provider is
// google or github. The browser is redirected to the provider's consent
// screen; state + PKCE verifier travel in short-lived httpOnly cookies
// (SameSite=Lax — the callback arrives as a top-level cross-site navigation,
// Strict would drop them).

import (
	"errors"
	"time"

	"github.com/gofiber/fiber/v2"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/usecase"
)

const (
	oauthStateCookie    = "oauth_state"
	oauthVerifierCookie = "oauth_verifier"
	oauthCookieTTL      = 10 * time.Minute
)

func (h *AuthHandler) registerOAuthRoutes(g fiber.Router, rl func(RouteLimit) fiber.Handler) {
	g.Get("/oauth/:provider", rl(RouteLimit{"oauth-start", 20, 15 * time.Minute}), h.oauthStart)
	g.Get("/oauth/:provider/callback", rl(RouteLimit{"oauth-callback", 20, 15 * time.Minute}), h.oauthCallback)
}

func (h *AuthHandler) oauthStart(c *fiber.Ctx) error {
	authURL, state, verifier, err := h.uc.OAuthStart(c.Context(), c.Params("provider"))
	if err != nil {
		return h.oauthRedirectError(c, oauthErrorCode(err))
	}
	h.setOAuthCookie(c, oauthStateCookie, state)
	h.setOAuthCookie(c, oauthVerifierCookie, verifier)
	return c.Redirect(authURL, fiber.StatusFound)
}

func (h *AuthHandler) oauthCallback(c *fiber.Ctx) error {
	defer func() {
		h.clearOAuthCookie(c, oauthStateCookie)
		h.clearOAuthCookie(c, oauthVerifierCookie)
	}()

	// User denied consent or the provider reported an error.
	if errParam := c.Query("error"); errParam != "" {
		return h.oauthRedirectError(c, "OAUTH_DENIED")
	}

	state := c.Query("state")
	cookieState := c.Cookies(oauthStateCookie)
	verifier := c.Cookies(oauthVerifierCookie)
	if state == "" || cookieState == "" || state != cookieState || verifier == "" {
		return h.oauthRedirectError(c, "OAUTH_STATE_MISMATCH")
	}
	code := c.Query("code")
	if code == "" {
		return h.oauthRedirectError(c, "OAUTH_DENIED")
	}

	out, err := h.uc.OAuthCallback(c.Context(), c.Params("provider"), code, verifier, sessionMeta(c))
	if err != nil {
		// A browser navigation: land on the app with a code, never raw JSON.
		return h.oauthRedirectError(c, oauthErrorCode(err))
	}

	// The callback is a top-level browser navigation: deliver the refresh
	// token as the D1 web cookie and bounce to the app; the FE then calls
	// POST /auth/refresh to obtain its access token.
	c.Cookie(&fiber.Cookie{
		Name:     refreshCookieName,
		Value:    out.RefreshToken,
		Expires:  out.RefreshExpiresAt,
		HTTPOnly: true,
		Secure:   true,
		SameSite: fiber.CookieSameSiteStrictMode,
		Path:     "/api/v1/auth",
	})
	return c.Redirect(h.appURL+"/oauth/callback?status=ok", fiber.StatusFound)
}

func oauthErrorCode(err error) string {
	switch {
	case errors.Is(err, usecase.ErrOAuthEmailUnverified):
		return "OAUTH_EMAIL_UNVERIFIED"
	case errors.Is(err, usecase.ErrOAuthNotConfigured):
		return "OAUTH_NOT_CONFIGURED"
	case errors.Is(err, usecase.ErrAccountBanned):
		return "ACCOUNT_BANNED"
	case errors.Is(err, usecase.ErrAccountDeletionPending):
		return "ACCOUNT_DELETION_PENDING"
	case errors.Is(err, usecase.ErrAccountSuspended), errors.Is(err, usecase.ErrAccountLocked):
		return "ACCOUNT_SUSPENDED"
	default:
		return "OAUTH_FAILED"
	}
}

func (h *AuthHandler) oauthRedirectError(c *fiber.Ctx, code string) error {
	return c.Redirect(h.appURL+"/oauth/callback?status=error&code="+code, fiber.StatusFound)
}

func (h *AuthHandler) setOAuthCookie(c *fiber.Ctx, name, value string) {
	c.Cookie(&fiber.Cookie{
		Name:     name,
		Value:    value,
		Expires:  time.Now().Add(oauthCookieTTL),
		HTTPOnly: true,
		Secure:   true,
		SameSite: fiber.CookieSameSiteLaxMode,
		Path:     "/api/v1/auth/oauth",
	})
}

func (h *AuthHandler) clearOAuthCookie(c *fiber.Ctx, name string) {
	c.Cookie(&fiber.Cookie{
		Name:     name,
		Value:    "",
		Expires:  time.Now().Add(-time.Hour),
		HTTPOnly: true,
		Secure:   true,
		SameSite: fiber.CookieSameSiteLaxMode,
		Path:     "/api/v1/auth/oauth",
	})
}
