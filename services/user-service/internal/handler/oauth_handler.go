package handler

// Google OAuth endpoints (01_AUTH_WALLET.md §4, auth-4). The browser is
// redirected to Google's consent screen; state + PKCE verifier travel in
// short-lived httpOnly cookies (SameSite=Lax — the callback arrives as a
// top-level cross-site navigation, Strict would drop them).

import (
	"time"

	"github.com/gofiber/fiber/v2"
)

const (
	oauthStateCookie    = "oauth_state"
	oauthVerifierCookie = "oauth_verifier"
	oauthCookieTTL      = 10 * time.Minute
)

func (h *AuthHandler) registerOAuthRoutes(g fiber.Router, rl func(RouteLimit) fiber.Handler) {
	g.Get("/oauth/google", rl(RouteLimit{"oauth-start", 20, 15 * time.Minute}), h.oauthGoogleStart)
	g.Get("/oauth/google/callback", rl(RouteLimit{"oauth-callback", 20, 15 * time.Minute}), h.oauthGoogleCallback)
}

func (h *AuthHandler) oauthGoogleStart(c *fiber.Ctx) error {
	authURL, state, verifier, err := h.uc.OAuthGoogleStart(c.Context())
	if err != nil {
		return mapAuthError(c, err)
	}
	h.setOAuthCookie(c, oauthStateCookie, state)
	h.setOAuthCookie(c, oauthVerifierCookie, verifier)
	return c.Redirect(authURL, fiber.StatusFound)
}

func (h *AuthHandler) oauthGoogleCallback(c *fiber.Ctx) error {
	defer func() {
		h.clearOAuthCookie(c, oauthStateCookie)
		h.clearOAuthCookie(c, oauthVerifierCookie)
	}()

	// User denied consent or Google reported an error.
	if errParam := c.Query("error"); errParam != "" {
		return h.oauthRedirectError(c, "OAUTH_DENIED")
	}

	state := c.Query("state")
	cookieState := c.Cookies(oauthStateCookie)
	verifier := c.Cookies(oauthVerifierCookie)
	if state == "" || cookieState == "" || state != cookieState || verifier == "" {
		return Fail(c, fiber.StatusBadRequest, "OAUTH_STATE_MISMATCH", "state không khớp — thử đăng nhập lại")
	}
	code := c.Query("code")
	if code == "" {
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "missing code")
	}

	out, err := h.uc.OAuthGoogleCallback(c.Context(), code, verifier, sessionMeta(c))
	if err != nil {
		return mapAuthError(c, err)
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
