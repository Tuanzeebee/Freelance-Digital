package handler

import (
	"context"
	"errors"
	"strings"
	"time"

	"github.com/go-playground/validator/v10"
	"github.com/gofiber/fiber/v2"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/email"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/middleware"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/usecase"
)

var validate = validator.New()

// mailCtx tags the request context with the UI language (the web sends it as
// Accept-Language) so mails triggered by the request go out in that language.
func mailCtx(c *fiber.Ctx) context.Context {
	return email.WithLang(c.Context(), email.LangFromHeader(c.Get(fiber.HeaderAcceptLanguage)))
}

const refreshCookieName = "refresh_token"

// AuthHandler exposes /auth/* endpoints (01_AUTH_WALLET.md §4).
type AuthHandler struct {
	uc      *usecase.AuthUsecase
	limiter middleware.Limiter // per-key (email) limits; per-IP limits are route middleware
	appURL  string             // web app base — OAuth callback redirects land here
}

// NewAuthHandler constructs an AuthHandler. limiter may be nil (tests).
func NewAuthHandler(uc *usecase.AuthUsecase, limiter middleware.Limiter, appURL string) *AuthHandler {
	return &AuthHandler{uc: uc, limiter: limiter, appURL: strings.TrimRight(appURL, "/")}
}

// RateLimits per spec §7, applied per client IP by route middleware.
type RouteLimit struct {
	Scope  string
	Limit  int
	Window time.Duration
}

// Register wires /auth/* under the given group. requireAuth guards the
// endpoints that need an access token. limits builds the per-IP rate-limit
// middleware for a scope.
func (h *AuthHandler) Register(r fiber.Router, requireAuth fiber.Handler, rl func(RouteLimit) fiber.Handler) {
	g := r.Group("/auth")
	g.Post("/register", rl(RouteLimit{"register", 5, time.Hour}), h.register)
	g.Post("/verify-email", rl(RouteLimit{"verify-email", 10, time.Hour}), h.verifyEmail)
	g.Post("/resend-otp", rl(RouteLimit{"resend-otp", 10, time.Hour}), h.resendOTP)
	g.Post("/login", rl(RouteLimit{"login", 20, 15 * time.Minute}), h.login)
	g.Post("/refresh", rl(RouteLimit{"refresh", 60, 15 * time.Minute}), h.refresh)
	g.Post("/logout", requireAuth, h.logout)
	g.Post("/logout-all", requireAuth, h.logoutAll)
	g.Post("/forgot-password", rl(RouteLimit{"forgot-password", 5, time.Hour}), h.forgotPassword)
	g.Post("/reset-password", rl(RouteLimit{"reset-password", 10, time.Hour}), h.resetPassword)
	g.Post("/email/start", rl(RouteLimit{"email-start", 10, time.Hour}), h.emailStart)
	g.Post("/email/verify", rl(RouteLimit{"email-verify", 20, 15 * time.Minute}), h.emailVerify)
	h.registerWalletRoutes(g, requireAuth, rl)
	h.registerPrivyRoutes(g, requireAuth, rl)
	h.registerMFARoutes(g, requireAuth, rl)
	h.registerOAuthRoutes(g, rl)
}

// ---- requests ----

type registerRequest struct {
	Email       string `json:"email" validate:"required,email"`
	Password    string `json:"password" validate:"required"`
	Username    string `json:"username" validate:"omitempty,min=3,max=50,alphanum"`
	DisplayName string `json:"display_name" validate:"omitempty,max=100"`
}

type verifyEmailRequest struct {
	Email string `json:"email" validate:"required,email"`
	OTP   string `json:"otp" validate:"required,len=6,numeric"`
}

type emailOnlyRequest struct {
	Email string `json:"email" validate:"required,email"`
}

type loginRequest struct {
	Email    string `json:"email" validate:"required,email"`
	Password string `json:"password" validate:"required"`
}

type refreshRequest struct {
	RefreshToken string `json:"refresh_token"`
}

type resetPasswordRequest struct {
	Token       string `json:"token" validate:"required"`
	NewPassword string `json:"new_password" validate:"required"`
}

// parseBody parses and validates the JSON body. It returns false after writing the
// 400 itself, so the handler must stop with `return nil`. (Returning an error
// instead would let Fiber's default handler replace the JSON envelope.)
func parseBody(c *fiber.Ctx, dst any) bool {
	if err := c.BodyParser(dst); err != nil {
		_ = Fail(c, fiber.StatusBadRequest, "INVALID_BODY", "malformed JSON")
		return false
	}
	if err := validate.Struct(dst); err != nil {
		_ = Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", err.Error())
		return false
	}
	return true
}

// sessionMeta pulls request context for session records / audits.
func sessionMeta(c *fiber.Ctx) usecase.SessionMeta {
	return usecase.SessionMeta{IP: c.IP(), UserAgent: string(c.Request().Header.UserAgent())}
}

// allowKey enforces a per-key (email/account) rate limit inside the handler,
// complementing the per-IP route middleware (spec §7 right-hand column). Keys are
// case-folded like the account lookup, so Victim@x.com and victim@x.com share one budget.
func (h *AuthHandler) allowKey(c *fiber.Ctx, key string, limit int, window time.Duration) bool {
	if h.limiter == nil {
		return true
	}
	key = strings.ToLower(strings.Join(strings.Fields(key), "")) // emails hold no whitespace
	allowed, _, err := h.limiter.Allow(c.Context(), key, limit, window)
	if err != nil {
		return true // fail open, consistent with middleware.RateLimit
	}
	return allowed
}

// ---- handlers ----

func (h *AuthHandler) register(c *fiber.Ctx) error {
	var req registerRequest
	if !parseBody(c, &req) {
		return nil
	}
	if err := h.uc.Register(mailCtx(c), usecase.RegisterInput{
		Email:       req.Email,
		Password:    req.Password,
		Username:    req.Username,
		DisplayName: req.DisplayName,
	}); err != nil {
		return mapAuthError(c, err)
	}
	// 202 whether or not the email was already taken (§6.2 anti-enumeration).
	return Accepted(c, fiber.Map{"message": "verification code sent if the email is available"})
}

func (h *AuthHandler) verifyEmail(c *fiber.Ctx) error {
	var req verifyEmailRequest
	if !parseBody(c, &req) {
		return nil
	}
	if err := h.uc.VerifyEmail(c.Context(), req.Email, req.OTP); err != nil {
		return mapAuthError(c, err)
	}
	return OK(c, fiber.Map{"verified": true})
}

func (h *AuthHandler) resendOTP(c *fiber.Ctx) error {
	var req emailOnlyRequest
	if !parseBody(c, &req) {
		return nil
	}
	if !h.allowKey(c, "resend-otp:email:"+req.Email, 3, time.Hour) {
		return tooMany(c)
	}
	if err := h.uc.ResendOTP(mailCtx(c), req.Email); err != nil {
		return mapAuthError(c, err)
	}
	return Accepted(c, fiber.Map{"message": "verification code sent if the email is registered"})
}

func (h *AuthHandler) login(c *fiber.Ctx) error {
	var req loginRequest
	if !parseBody(c, &req) {
		return nil
	}
	if !h.allowKey(c, "login:email:"+req.Email, 5, 15*time.Minute) {
		return tooMany(c)
	}
	out, err := h.uc.Login(c.Context(), req.Email, req.Password, sessionMeta(c))
	if err != nil {
		return mapAuthError(c, err)
	}
	if out.MFARequired {
		// §4: no access token yet — exchange the mfa_token at /auth/mfa/verify.
		return OK(c, fiber.Map{"mfa_required": true, "mfa_token": out.MFAToken})
	}
	return h.deliverAuth(c, out)
}

// emailStart mails a passwordless login code (ADR-005). Always 202 so the
// response never reveals whether the email has an account.
func (h *AuthHandler) emailStart(c *fiber.Ctx) error {
	var req emailOnlyRequest
	if !parseBody(c, &req) {
		return nil
	}
	if !h.allowKey(c, "email-start:email:"+strings.ToLower(req.Email), 3, 15*time.Minute) {
		return tooMany(c)
	}
	if err := h.uc.EmailStart(mailCtx(c), req.Email); err != nil {
		return Fail(c, fiber.StatusInternalServerError, "INTERNAL", "không gửi được mã — thử lại sau")
	}
	return Accepted(c, fiber.Map{"message": "login code sent"})
}

// emailVerify redeems the code: session, or mfa_token when TOTP is on.
func (h *AuthHandler) emailVerify(c *fiber.Ctx) error {
	var req verifyEmailRequest
	if !parseBody(c, &req) {
		return nil
	}
	out, err := h.uc.EmailVerify(c.Context(), req.Email, req.OTP, sessionMeta(c))
	if err != nil {
		return mapAuthError(c, err)
	}
	if out.MFARequired {
		return OK(c, fiber.Map{"mfa_required": true, "mfa_token": out.MFAToken})
	}
	return h.deliverAuth(c, out)
}

func (h *AuthHandler) refresh(c *fiber.Ctx) error {
	raw := h.refreshTokenFrom(c)
	if raw == "" {
		return Fail(c, fiber.StatusBadRequest, "INVALID_BODY", "refresh_token required (body or cookie)")
	}
	out, err := h.uc.Refresh(c.Context(), raw, sessionMeta(c))
	if err != nil {
		return mapAuthError(c, err)
	}
	return h.deliverAuth(c, out)
}

func (h *AuthHandler) logout(c *fiber.Ctx) error {
	raw := h.refreshTokenFrom(c) // optional — jti denylisting still happens
	err := h.uc.Logout(c.Context(), raw, middleware.JTIFromContext(c), middleware.TokenExpiryFromContext(c))
	if err != nil {
		return Fail(c, fiber.StatusInternalServerError, "INTERNAL", "logout failed")
	}
	h.clearRefreshCookie(c)
	return OK(c, fiber.Map{"revoked": true})
}

func (h *AuthHandler) logoutAll(c *fiber.Ctx) error {
	accountID, ok := middleware.AccountIDFromContext(c)
	if !ok {
		return Fail(c, fiber.StatusUnauthorized, "UNAUTHORIZED", "missing account context")
	}
	err := h.uc.LogoutAll(c.Context(), accountID, middleware.JTIFromContext(c), middleware.TokenExpiryFromContext(c))
	if err != nil {
		return Fail(c, fiber.StatusInternalServerError, "INTERNAL", "logout failed")
	}
	h.clearRefreshCookie(c)
	return OK(c, fiber.Map{"revoked_all": true})
}

func (h *AuthHandler) forgotPassword(c *fiber.Ctx) error {
	var req emailOnlyRequest
	if !parseBody(c, &req) {
		return nil
	}
	if !h.allowKey(c, "forgot-password:email:"+req.Email, 3, time.Hour) {
		return tooMany(c)
	}
	if err := h.uc.ForgotPassword(mailCtx(c), req.Email); err != nil {
		// §6.2: identical response no matter what happened internally.
		return Accepted(c, fiber.Map{"message": "reset link sent if the email is registered"})
	}
	return Accepted(c, fiber.Map{"message": "reset link sent if the email is registered"})
}

func (h *AuthHandler) resetPassword(c *fiber.Ctx) error {
	var req resetPasswordRequest
	if !parseBody(c, &req) {
		return nil
	}
	if err := h.uc.ResetPassword(c.Context(), req.Token, req.NewPassword); err != nil {
		return mapAuthError(c, err)
	}
	return OK(c, fiber.Map{"reset": true})
}

// ---- D1 hybrid refresh transport ----

// isWebClient implements decision D1: browsers send X-Client-Type: web and get
// the refresh token as an httpOnly cookie; mobile (or absent header) gets it
// in the response body.
func isWebClient(c *fiber.Ctx) bool {
	return c.Get("X-Client-Type") == "web"
}

func (h *AuthHandler) deliverAuth(c *fiber.Ctx, out *usecase.AuthOutput) error {
	if isWebClient(c) {
		c.Cookie(&fiber.Cookie{
			Name:     refreshCookieName,
			Value:    out.RefreshToken,
			Expires:  out.RefreshExpiresAt,
			HTTPOnly: true,
			Secure:   true,
			SameSite: fiber.CookieSameSiteStrictMode,
			Path:     "/api/v1/auth",
		})
		return OK(c, fiber.Map{
			"account":            out.Account,
			"access_token":       out.AccessToken,
			"access_expires_at":  out.AccessExpiresAt,
			"refresh_expires_at": out.RefreshExpiresAt,
		})
	}
	return OK(c, out)
}

func (h *AuthHandler) refreshTokenFrom(c *fiber.Ctx) string {
	var req refreshRequest
	if err := c.BodyParser(&req); err == nil && req.RefreshToken != "" {
		return req.RefreshToken
	}
	return c.Cookies(refreshCookieName)
}

func (h *AuthHandler) clearRefreshCookie(c *fiber.Ctx) {
	c.Cookie(&fiber.Cookie{
		Name:     refreshCookieName,
		Value:    "",
		Expires:  time.Now().Add(-time.Hour),
		HTTPOnly: true,
		Secure:   true,
		SameSite: fiber.CookieSameSiteStrictMode,
		Path:     "/api/v1/auth",
	})
}

func tooMany(c *fiber.Ctx) error {
	c.Set(fiber.HeaderRetryAfter, "900")
	return Fail(c, fiber.StatusTooManyRequests, "RATE_LIMITED", "too many requests")
}

// mapAuthError translates usecase errors to the §8 error codes.
func mapAuthError(c *fiber.Ctx, err error) error {
	switch {
	case errors.Is(err, usecase.ErrInvalidCredentials):
		return Fail(c, fiber.StatusUnauthorized, "INVALID_CREDENTIALS", "email hoặc mật khẩu không đúng")
	case errors.Is(err, usecase.ErrWeakPassword):
		return Fail(c, fiber.StatusBadRequest, "WEAK_PASSWORD", "mật khẩu tối thiểu 10 ký tự và không nằm trong danh sách phổ biến")
	case errors.Is(err, usecase.ErrEmailNotVerified):
		return Fail(c, fiber.StatusForbidden, "EMAIL_NOT_VERIFIED", "email chưa được xác thực")
	case errors.Is(err, usecase.ErrAccountLocked):
		return Fail(c, fiber.StatusLocked, "ACCOUNT_LOCKED", "tài khoản tạm khoá do đăng nhập sai nhiều lần")
	case errors.Is(err, usecase.ErrAccountSuspended):
		return Fail(c, fiber.StatusForbidden, "ACCOUNT_SUSPENDED", "tài khoản đang bị đình chỉ")
	case errors.Is(err, usecase.ErrAccountBanned):
		return Fail(c, fiber.StatusForbidden, "ACCOUNT_BANNED", "tài khoản đã bị cấm")
	case errors.Is(err, usecase.ErrAccountDeletionPending):
		return Fail(c, fiber.StatusForbidden, "ACCOUNT_DELETION_PENDING", "tài khoản đang chờ xoá")
	case errors.Is(err, usecase.ErrMFATokenInvalid):
		return Fail(c, fiber.StatusUnauthorized, "MFA_TOKEN_INVALID", "mfa_token không hợp lệ hoặc đã hết hạn — đăng nhập lại")
	case errors.Is(err, usecase.ErrMFACodeInvalid):
		return Fail(c, fiber.StatusUnauthorized, "MFA_INVALID_CODE", "mã 2FA không đúng")
	case errors.Is(err, usecase.ErrTOTPAlreadyEnabled):
		return Fail(c, fiber.StatusConflict, "TOTP_ALREADY_ENABLED", "2FA đã được bật trên tài khoản này")
	case errors.Is(err, usecase.ErrTOTPNotSetup):
		return Fail(c, fiber.StatusBadRequest, "TOTP_NOT_SETUP", "2FA chưa được thiết lập")
	case errors.Is(err, usecase.ErrOAuthNotConfigured):
		return Fail(c, fiber.StatusServiceUnavailable, "OAUTH_NOT_CONFIGURED", "nhà cung cấp đăng nhập này chưa được cấu hình trên môi trường này")
	case errors.Is(err, usecase.ErrOAuthEmailUnverified):
		return Fail(c, fiber.StatusForbidden, "OAUTH_EMAIL_UNVERIFIED", "email chưa được nhà cung cấp xác thực — không thể liên kết (D3)")
	case errors.Is(err, usecase.ErrOAuthExchangeFailed):
		return Fail(c, fiber.StatusUnauthorized, "OAUTH_EXCHANGE_FAILED", "trao đổi mã OAuth thất bại — thử đăng nhập lại")
	case errors.Is(err, usecase.ErrPrivyNotConfigured):
		return Fail(c, fiber.StatusServiceUnavailable, "PRIVY_NOT_CONFIGURED", "đăng nhập Privy chưa được cấu hình trên môi trường này")
	case errors.Is(err, usecase.ErrPrivyIdentityMismatch):
		return Fail(c, fiber.StatusForbidden, "PRIVY_IDENTITY_MISMATCH", "danh tính Privy không thuộc tài khoản này")
	case errors.Is(err, usecase.ErrOTPInvalid):
		return Fail(c, fiber.StatusUnauthorized, "OTP_INVALID", "mã xác thực không đúng hoặc đã hết hạn")
	case errors.Is(err, usecase.ErrTokenReused):
		return Fail(c, fiber.StatusUnauthorized, "TOKEN_REUSED", "refresh token đã bị dùng lại — toàn bộ phiên bị thu hồi")
	case errors.Is(err, usecase.ErrInvalidToken):
		return Fail(c, fiber.StatusUnauthorized, "TOKEN_INVALID", "token không hợp lệ hoặc đã hết hạn")
	case errors.Is(err, usecase.ErrSIWEDomainMismatch):
		return Fail(c, fiber.StatusBadRequest, "SIWE_DOMAIN_MISMATCH", "domain trong message không khớp")
	case errors.Is(err, usecase.ErrSIWEChainUnsupported):
		return Fail(c, fiber.StatusBadRequest, "SIWE_CHAIN_UNSUPPORTED", "chain không được hỗ trợ (Fuji 43113 / Avalanche 43114)")
	case errors.Is(err, usecase.ErrSIWEExpired):
		return Fail(c, fiber.StatusUnauthorized, "SIWE_EXPIRED", "message đã hết hạn — xin nonce mới")
	case errors.Is(err, usecase.ErrSIWENonceInvalid):
		return Fail(c, fiber.StatusUnauthorized, "SIWE_NONCE_INVALID", "nonce không hợp lệ hoặc đã dùng")
	case errors.Is(err, usecase.ErrSIWEBadSignature):
		return Fail(c, fiber.StatusUnauthorized, "SIWE_BAD_SIGNATURE", "chữ ký không khớp với địa chỉ ví")
	case errors.Is(err, usecase.ErrSIWEBindingMismatch):
		return Fail(c, fiber.StatusBadRequest, "SIWE_BINDING_MISMATCH", "message không được ràng buộc đúng tài khoản (Resources)")
	case errors.Is(err, usecase.ErrSIWEBadMessage):
		return Fail(c, fiber.StatusBadRequest, "SIWE_BAD_MESSAGE", "message SIWE không hợp lệ")
	case errors.Is(err, usecase.ErrWalletAlreadyLinked):
		return Fail(c, fiber.StatusConflict, "WALLET_ALREADY_LINKED", "ví đã được liên kết với một tài khoản")
	case errors.Is(err, usecase.ErrWalletLastCredential):
		return Fail(c, fiber.StatusBadRequest, "WALLET_LAST_CREDENTIAL", "không thể xoá ví cuối cùng của tài khoản không có mật khẩu")
	case errors.Is(err, usecase.ErrEmbeddedWalletUsePrivy):
		return Fail(c, fiber.StatusForbidden, "EMBEDDED_WALLET_USE_PRIVY", "ví nhúng chỉ đăng nhập được bằng Google, GitHub hoặc mã email")
	case errors.Is(err, usecase.ErrWalletNotFound):
		return Fail(c, fiber.StatusNotFound, "NOT_FOUND", "không tìm thấy ví")
	case errors.Is(err, usecase.ErrWalletTypeInvalid):
		return Fail(c, fiber.StatusBadRequest, "WALLET_TYPE_INVALID", "loại ví phải là metamask, okx hoặc core; ví nhúng không đổi được")
	case errors.Is(err, usecase.ErrEmbeddedWalletUnlink):
		return Fail(c, fiber.StatusConflict, "WALLET_EMBEDDED_LOCKED", "ví nhúng gắn với phương thức đăng nhập Privy nên không gỡ được")
	case errors.Is(err, usecase.ErrEmailTaken):
		return Fail(c, fiber.StatusConflict, "EMAIL_TAKEN", "email đã được đăng ký")
	case errors.Is(err, usecase.ErrUsernameTaken):
		return Fail(c, fiber.StatusConflict, "USERNAME_TAKEN", "username đã được sử dụng")
	default:
		return Fail(c, fiber.StatusInternalServerError, "INTERNAL", "internal error")
	}
}
