package usecase

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"math/big"
	"strings"
	"time"

	"github.com/google/uuid"

	appcrypto "github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/crypto"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/email"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/oauth"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/privy"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/repository"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/token"
)

// Errors returned by AuthUsecase that handlers map to the error codes of
// 01_AUTH_WALLET.md §8.
var (
	ErrInvalidCredentials = errors.New("invalid credentials")
	ErrAccountBanned      = errors.New("account banned")
	ErrAccountSuspended   = errors.New("account suspended")
	// ErrAccountDeletionPending: the owner asked to delete this account.
	ErrAccountDeletionPending = errors.New("account deletion pending")
	ErrAccountLocked          = errors.New("account locked")
	ErrEmailNotVerified       = errors.New("email not verified")
	ErrEmailTaken             = errors.New("email already registered")
	ErrUsernameTaken          = errors.New("username already taken")
	ErrInvalidToken           = errors.New("invalid or expired token")
	ErrTokenReused            = errors.New("refresh token reuse detected")
	ErrOTPInvalid             = errors.New("invalid or expired otp")
	// ErrPrivyNotConfigured: PRIVY_APP_ID / PRIVY_VERIFICATION_KEY unset (ADR-010).
	ErrPrivyNotConfigured = errors.New("privy login not configured")
	// ErrPrivyIdentityMismatch: /auth/privy/sync got another Privy user's token.
	ErrPrivyIdentityMismatch = errors.New("privy identity does not belong to this account")
	// ErrWeakPassword re-exported so handlers need not import internal/crypto.
	ErrWeakPassword = appcrypto.ErrWeakPassword
)

// Brute-force policy (spec §6.4) and code TTLs (spec §2.7).
const (
	maxFailedLogins = 10
	lockDuration    = 15 * time.Minute
	otpTTL          = 10 * time.Minute
	otpMaxAttempts  = 5
	resetTokenTTL   = 15 * time.Minute
	// refreshReuseGrace: a used refresh token presented again this soon, while none of its
	// successors was used, is a lost response (reload mid-request, two tabs), not theft (ADR-010).
	refreshReuseGrace = 30 * time.Second
)

func otpKey(id uuid.UUID) string         { return "auth:otp:" + id.String() }
func otpAttemptsKey(id uuid.UUID) string { return "auth:otp:attempts:" + id.String() }
func resetKey(tokenHash string) string   { return "auth:pwreset:" + tokenHash }
func denylistKey(jti string) string      { return "auth:denylist:" + jti }

// RegisterInput is the signup payload. Email + password are required;
// username/display name are optional profile hints.
type RegisterInput struct {
	Email       string
	Password    string
	Username    string
	DisplayName string
}

// SessionMeta carries request context recorded against sessions and audits.
type SessionMeta struct {
	IP        string
	UserAgent string
}

// AuthOutput bundles what handlers return to the client on login / refresh.
// When MFARequired is set, only MFAToken is populated — the client must call
// /auth/mfa/verify to obtain the real token pair (spec §4).
type AuthOutput struct {
	Account          *entity.Account `json:"account,omitempty"`
	AccessToken      string          `json:"access_token,omitempty"`
	AccessExpiresAt  time.Time       `json:"access_expires_at,omitempty"`
	RefreshToken     string          `json:"refresh_token,omitempty"`
	RefreshExpiresAt time.Time       `json:"refresh_expires_at,omitempty"`

	MFARequired bool   `json:"mfa_required,omitempty"`
	MFAToken    string `json:"mfa_token,omitempty"`
}

// AuthDeps wires AuthUsecase's collaborators.
type AuthDeps struct {
	Accounts   repository.AccountRepository
	Refresh    repository.RefreshTokenRepository
	RBAC       repository.RBACRepository
	Outbox     repository.OutboxRepository
	Wallets    repository.WalletRepository
	TOTP       repository.TOTPRepository
	OAuth      repository.OAuthRepository
	Tx         repository.Tx
	Tokens     *token.Service
	Codes      CodeStore
	Mail       email.Sender
	Audit      AuditSink
	TOTPCipher *appcrypto.AEAD // seals TOTP secrets (TOTP_ENC_KEY, §6.5)
	// OAuthProviders exchanges authorization codes, keyed by provider name
	// ("google", "github"). Missing or unconfigured entries make
	// /auth/oauth/:provider answer OAUTH_NOT_CONFIGURED.
	OAuthProviders map[string]oauth.Provider
	// Privy verifies Privy tokens offline (ADR-010); nil = Privy login off.
	Privy       *privy.Verifier
	PrivyRepo   repository.PrivyRepository
	RefreshTTL  time.Duration
	DefaultRole string // role granted on registration; spec §15: CLIENT
	AppURL      string // base URL used in password-reset links

	// SIWE (spec §5): the domain clients see, the app URI in the message and
	// the chain allowlist (D5: Fuji 43113, Avalanche mainnet 43114).
	SIWEDomain   string
	SIWEURI      string
	SIWEChainIDs []int64
}

// AuthUsecase implements auth-1/2/5/6/7 (email auth, refresh rotation with
// reuse detection, logout, password reset).
type AuthUsecase struct {
	accounts       repository.AccountRepository
	refresh        repository.RefreshTokenRepository
	rbac           repository.RBACRepository
	outbox         repository.OutboxRepository
	wallets        repository.WalletRepository
	totp           repository.TOTPRepository
	oauthRepo      repository.OAuthRepository
	tx             repository.Tx
	tokens         *token.Service
	codes          CodeStore
	mail           email.Sender
	audit          AuditSink
	totpCipher     *appcrypto.AEAD
	oauthProviders map[string]oauth.Provider
	privy          *privy.Verifier
	privyRepo      repository.PrivyRepository
	refreshTTL     time.Duration
	defaultRole    string
	appURL         string

	siweDomain   string
	siweURI      string
	siweChainIDs []int64

	now func() time.Time
}

// NewAuthUsecase constructs an AuthUsecase from its dependency bundle.
func NewAuthUsecase(d AuthDeps) *AuthUsecase {
	if d.RefreshTTL <= 0 {
		d.RefreshTTL = 7 * 24 * time.Hour
	}
	u := &AuthUsecase{
		accounts:       d.Accounts,
		refresh:        d.Refresh,
		rbac:           d.RBAC,
		outbox:         d.Outbox,
		wallets:        d.Wallets,
		totp:           d.TOTP,
		oauthRepo:      d.OAuth,
		tx:             d.Tx,
		tokens:         d.Tokens,
		codes:          d.Codes,
		mail:           d.Mail,
		audit:          d.Audit,
		totpCipher:     d.TOTPCipher,
		oauthProviders: d.OAuthProviders,
		privy:          d.Privy,
		privyRepo:      d.PrivyRepo,
		refreshTTL:     d.RefreshTTL,
		defaultRole:    d.DefaultRole,
		appURL:         strings.TrimRight(d.AppURL, "/"),
		siweDomain:     d.SIWEDomain,
		siweURI:        d.SIWEURI,
		siweChainIDs:   d.SIWEChainIDs,
		now:            func() time.Time { return time.Now().UTC() },
	}
	u.logSIWEConfig()
	return u
}

// guardAccountLoginable is the single account-status gate (spec §6.3). It MUST
// be called on every code path that mints tokens: login, refresh, and later
// wallet-verify, oauth-callback, mfa-verify.
func (u *AuthUsecase) guardAccountLoginable(acct *entity.Account) error {
	if acct.LockedUntil != nil && u.now().Before(*acct.LockedUntil) {
		return ErrAccountLocked
	}
	if accountIsBanned(acct, u.now()) || acct.OnChainBanned {
		return ErrAccountBanned
	}
	if acct.DeletionRequestedAt != nil {
		return ErrAccountDeletionPending
	}
	switch acct.Status {
	case entity.StatusBanned:
		return ErrAccountBanned
	case entity.StatusSuspended:
		return ErrAccountSuspended
	case entity.StatusPendingVerification:
		return ErrEmailNotVerified
	case entity.StatusDeleted:
		return ErrInvalidCredentials
	}
	return nil
}

// Register creates a pending_verification account, grants the default role,
// stores an OTP in the code store and emails it. Always succeeds for an
// already-registered email (anti-enumeration §6.2) — the owner gets a warning
// mail instead of an OTP. No tokens are returned; login happens after verify.
func (u *AuthUsecase) Register(ctx context.Context, in RegisterInput) error {
	emailAddr := strings.ToLower(strings.TrimSpace(in.Email))
	username := strings.ToLower(strings.TrimSpace(in.Username))
	if emailAddr == "" || in.Password == "" {
		return fmt.Errorf("AuthUsecase.Register: %w: missing fields", ErrInvalidCredentials)
	}
	if err := appcrypto.ValidatePassword(in.Password); err != nil {
		return fmt.Errorf("AuthUsecase.Register: %w", err)
	}

	if existing, err := u.accounts.GetByEmail(ctx, emailAddr); err == nil && existing != nil {
		// §6.2: identical 202 either way; notify the real owner.
		if mailErr := u.mail.Send(ctx, emailAddr, email.T(ctx, "Đăng ký Prova", "Prova sign-up attempt"),
			email.T(ctx,
				"Ai đó vừa thử đăng ký tài khoản Prova bằng email của bạn. Nếu là bạn, hãy đăng nhập hoặc dùng Quên mật khẩu.",
				"Someone just tried to sign up for Prova with your email. If it was you, sign in or use Forgot password.")); mailErr != nil {
			log.Printf("auth: register warning mail failed: %v", mailErr)
		}
		return nil
	} else if err != nil && !errors.Is(err, repository.ErrNotFound) {
		return fmt.Errorf("AuthUsecase.Register: check email: %w", err)
	}

	if username != "" {
		if existing, err := u.accounts.GetByUsername(ctx, username); err == nil && existing != nil {
			return ErrUsernameTaken
		} else if err != nil && !errors.Is(err, repository.ErrNotFound) {
			return fmt.Errorf("AuthUsecase.Register: check username: %w", err)
		}
	}

	hash, err := appcrypto.HashPassword(in.Password)
	if err != nil {
		return fmt.Errorf("AuthUsecase.Register: %w", err)
	}
	id, err := uuid.NewV7()
	if err != nil {
		return fmt.Errorf("AuthUsecase.Register: id: %w", err)
	}
	acct := &entity.Account{
		ID:           id,
		Username:     username,
		Email:        emailAddr,
		PasswordHash: hash,
		DisplayName:  in.DisplayName,
		Status:       entity.StatusPendingVerification,
		TokenVersion: 1,
	}

	err = u.tx.WithinTx(ctx, func(r repository.Repos) error {
		if err := r.Accounts.Create(ctx, acct); err != nil {
			return fmt.Errorf("create account: %w", err)
		}
		if err := r.Profiles.Create(ctx, bootstrapProfile(acct)); err != nil {
			return fmt.Errorf("create profile: %w", err)
		}
		if u.defaultRole != "" {
			role, err := r.RBAC.GetRoleByCode(ctx, u.defaultRole)
			if err == nil && role != nil {
				if err := r.RBAC.AssignRole(ctx, acct.ID, role.ID, nil); err != nil {
					return fmt.Errorf("assign default role: %w", err)
				}
			}
		}
		return r.Outbox.Insert(ctx, "auth.account.registered", map[string]any{
			"account_id": acct.ID, "email": acct.Email, "role": u.defaultRole, "at": u.now(),
		})
	})
	if err != nil {
		return fmt.Errorf("AuthUsecase.Register: %w", err)
	}

	if err := u.sendOTP(ctx, acct); err != nil {
		// Account exists; the user can still request /resend-otp.
		log.Printf("auth: initial OTP send failed for %s: %v", acct.ID, err)
	}
	return nil
}

// sendOTP generates a 6-digit code, stores its hash (TTL 10m), resets the
// attempt counter and emails the code.
func (u *AuthUsecase) sendOTP(ctx context.Context, acct *entity.Account) error {
	n, err := rand.Int(rand.Reader, big.NewInt(1_000_000))
	if err != nil {
		return fmt.Errorf("sendOTP: %w", err)
	}
	code := fmt.Sprintf("%06d", n.Int64())
	if err := u.codes.Set(ctx, otpKey(acct.ID), hashCode(code), otpTTL); err != nil {
		return fmt.Errorf("sendOTP: store: %w", err)
	}
	if err := u.codes.Del(ctx, otpAttemptsKey(acct.ID)); err != nil {
		return fmt.Errorf("sendOTP: reset attempts: %w", err)
	}
	if err := u.mail.Send(ctx, acct.Email, email.T(ctx, "Mã xác thực Prova", "Your Prova verification code"),
		email.T(ctx,
			"Mã xác thực email của bạn là: "+code+"\nMã hết hạn sau 10 phút.",
			"Your email verification code is: "+code+"\nIt expires in 10 minutes.")); err != nil {
		return fmt.Errorf("sendOTP: mail: %w", err)
	}
	return nil
}

// VerifyEmail checks the OTP (max 5 attempts, then the code is invalidated)
// and activates the account.
func (u *AuthUsecase) VerifyEmail(ctx context.Context, emailAddr, otp string) error {
	acct, err := u.accounts.GetByEmail(ctx, strings.ToLower(strings.TrimSpace(emailAddr)))
	if errors.Is(err, repository.ErrNotFound) {
		return ErrOTPInvalid
	}
	if err != nil {
		return fmt.Errorf("AuthUsecase.VerifyEmail: %w", err)
	}
	if acct.Status != entity.StatusPendingVerification {
		if acct.EmailVerifiedAt != nil {
			return nil // idempotent
		}
		return ErrOTPInvalid
	}

	attempts, err := u.codes.Incr(ctx, otpAttemptsKey(acct.ID), otpTTL)
	if err != nil {
		return fmt.Errorf("AuthUsecase.VerifyEmail: attempts: %w", err)
	}
	if attempts > otpMaxAttempts {
		if err := u.codes.Del(ctx, otpKey(acct.ID)); err != nil {
			return fmt.Errorf("AuthUsecase.VerifyEmail: invalidate: %w", err)
		}
		return ErrOTPInvalid
	}

	stored, err := u.codes.Get(ctx, otpKey(acct.ID))
	if err != nil {
		return fmt.Errorf("AuthUsecase.VerifyEmail: load: %w", err)
	}
	if stored == "" || subtle.ConstantTimeCompare([]byte(stored), []byte(hashCode(otp))) != 1 {
		return ErrOTPInvalid
	}

	if err := u.codes.Del(ctx, otpKey(acct.ID)); err != nil {
		return fmt.Errorf("AuthUsecase.VerifyEmail: cleanup: %w", err)
	}
	_ = u.codes.Del(ctx, otpAttemptsKey(acct.ID))

	err = u.tx.WithinTx(ctx, func(r repository.Repos) error {
		if err := r.Accounts.MarkEmailVerified(ctx, acct.ID, u.now()); err != nil {
			return err
		}
		// Module 02: profiles.email_verified is denormalized for the badge —
		// same transaction so the two flags can never disagree.
		if err := r.Profiles.SetEmailVerified(ctx, acct.ID, true); err != nil {
			return err
		}
		return r.Outbox.Insert(ctx, "auth.account.verified", map[string]any{
			"account_id": acct.ID, "at": u.now(),
		})
	})
	if err != nil {
		return fmt.Errorf("AuthUsecase.VerifyEmail: %w", err)
	}
	return nil
}

// ResendOTP re-issues the verification code. Always succeeds from the
// caller's perspective (anti-enumeration); rate limits live at the handler.
func (u *AuthUsecase) ResendOTP(ctx context.Context, emailAddr string) error {
	acct, err := u.accounts.GetByEmail(ctx, strings.ToLower(strings.TrimSpace(emailAddr)))
	if errors.Is(err, repository.ErrNotFound) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("AuthUsecase.ResendOTP: %w", err)
	}
	if acct.Status != entity.StatusPendingVerification {
		return nil
	}
	if err := u.sendOTP(ctx, acct); err != nil {
		return fmt.Errorf("AuthUsecase.ResendOTP: %w", err)
	}
	return nil
}

// Login authenticates by email + password with uniform timing for unknown
// emails, brute-force lockout, the §6.3 status gate, and transparent
// bcrypt→argon2id rehash for pre-migration accounts.
func (u *AuthUsecase) Login(ctx context.Context, emailAddr, password string, meta SessionMeta) (*AuthOutput, error) {
	acct, err := u.accounts.GetByEmail(ctx, strings.ToLower(strings.TrimSpace(emailAddr)))
	if errors.Is(err, repository.ErrNotFound) {
		appcrypto.DummyVerify() // §6.2: same cost as a real verification
		return nil, ErrInvalidCredentials
	}
	if err != nil {
		return nil, fmt.Errorf("AuthUsecase.Login: %w", err)
	}

	if acct.LockedUntil != nil && u.now().Before(*acct.LockedUntil) {
		return nil, ErrAccountLocked
	}
	if acct.PasswordHash == "" {
		appcrypto.DummyVerify()
		return nil, ErrInvalidCredentials
	}

	ok, needsRehash, err := appcrypto.VerifyPassword(acct.PasswordHash, password)
	if err != nil {
		return nil, fmt.Errorf("AuthUsecase.Login: verify: %w", err)
	}
	if !ok {
		u.recordFailedLogin(ctx, acct, meta)
		return nil, ErrInvalidCredentials
	}

	if err := u.guardAccountLoginable(acct); err != nil {
		return nil, err
	}
	if acct.TOTPEnabled {
		// §4: return an intermediate mfa_token (TTL 5m), never a session.
		mfaToken, err := u.issueMFAToken(ctx, acct.ID)
		if err != nil {
			return nil, fmt.Errorf("AuthUsecase.Login: %w", err)
		}
		u.enqueueAudit(acct.ID, "login.mfa_required", meta, "")
		return &AuthOutput{MFARequired: true, MFAToken: mfaToken}, nil
	}

	if needsRehash {
		if newHash, hashErr := appcrypto.HashPassword(password); hashErr == nil {
			if updErr := u.accounts.UpdatePasswordHash(ctx, acct.ID, newHash); updErr != nil {
				log.Printf("auth: lazy rehash failed for %s: %v", acct.ID, updErr)
			}
		}
	}
	if acct.FailedLoginCount > 0 || acct.LockedUntil != nil {
		if err := u.accounts.SetFailedLogin(ctx, acct.ID, 0, nil); err != nil {
			return nil, fmt.Errorf("AuthUsecase.Login: reset counter: %w", err)
		}
	}
	if err := u.accounts.UpdateLastLogin(ctx, acct.ID, u.now()); err != nil {
		return nil, fmt.Errorf("AuthUsecase.Login: %w", err)
	}

	u.emitEvent(ctx, "auth.login.succeeded", map[string]any{
		"account_id": acct.ID, "method": "password", "ip": meta.IP, "at": u.now(),
	})
	u.enqueueAudit(acct.ID, "login.success", meta, "")

	return u.issueSession(ctx, acct, []string{"pwd"}, meta)
}

// recordFailedLogin implements §6.4: 10 strikes → 15-minute lock.
func (u *AuthUsecase) recordFailedLogin(ctx context.Context, acct *entity.Account, meta SessionMeta) {
	count := acct.FailedLoginCount + 1
	if count >= maxFailedLogins {
		until := u.now().Add(lockDuration)
		if err := u.accounts.SetFailedLogin(ctx, acct.ID, 0, &until); err != nil {
			log.Printf("auth: lock account %s failed: %v", acct.ID, err)
		}
		u.enqueueAudit(acct.ID, "login.locked", meta, "too many failed attempts")
		return
	}
	if err := u.accounts.SetFailedLogin(ctx, acct.ID, count, nil); err != nil {
		log.Printf("auth: bump failed_login_count %s failed: %v", acct.ID, err)
	}
	u.enqueueAudit(acct.ID, "login.failed", meta, "bad password")
}

// Refresh rotates the refresh token (spec §3.2). Presenting an already-used
// token is treated as theft: the whole family is revoked and TOKEN_REUSED is
// returned, unless it comes back within refreshReuseGrace and no successor was
// used yet, which only means the client lost the rotated token: it rotates again.
// The stored token_version must match the account's current one.
func (u *AuthUsecase) Refresh(ctx context.Context, rawRefresh string, meta SessionMeta) (*AuthOutput, error) {
	tok, err := u.refresh.GetByHash(ctx, token.HashRefreshToken(rawRefresh))
	if errors.Is(err, repository.ErrNotFound) {
		return nil, ErrInvalidToken
	}
	if err != nil {
		return nil, fmt.Errorf("AuthUsecase.Refresh: %w", err)
	}

	lostResponse := false
	if tok.UsedAt != nil && tok.RevokedAt == nil && u.now().Sub(*tok.UsedAt) <= refreshReuseGrace {
		used, err := u.refresh.SuccessorUsed(ctx, tok.ID)
		if err != nil {
			return nil, fmt.Errorf("AuthUsecase.Refresh: successor: %w", err)
		}
		lostResponse = !used
	}
	if lostResponse {
		u.enqueueAudit(tok.AccountID, "refresh.reuse_within_grace", meta, "family "+tok.FamilyID.String())
	} else if tok.UsedAt != nil {
		if err := u.refresh.RevokeFamily(ctx, tok.FamilyID); err != nil {
			return nil, fmt.Errorf("AuthUsecase.Refresh: revoke family: %w", err)
		}
		u.enqueueAudit(tok.AccountID, "refresh.reuse_detected", meta, "family "+tok.FamilyID.String()+" revoked")
		return nil, ErrTokenReused
	}
	if tok.RevokedAt != nil || u.now().After(tok.ExpiresAt) {
		return nil, ErrInvalidToken
	}

	acct, err := u.accounts.GetByID(ctx, tok.AccountID)
	if err != nil {
		return nil, fmt.Errorf("AuthUsecase.Refresh: %w", err)
	}
	if err := u.guardAccountLoginable(acct); err != nil {
		return nil, err
	}
	if tok.TokenVersion != acct.TokenVersion {
		if err := u.refresh.RevokeFamily(ctx, tok.FamilyID); err != nil {
			return nil, fmt.Errorf("AuthUsecase.Refresh: revoke stale family: %w", err)
		}
		return nil, ErrInvalidToken
	}

	raw, hash, err := token.GenerateRefreshToken()
	if err != nil {
		return nil, fmt.Errorf("AuthUsecase.Refresh: %w", err)
	}
	refreshExp := u.now().Add(u.refreshTTL)
	err = u.tx.WithinTx(ctx, func(r repository.Repos) error {
		if err := r.Refresh.MarkUsed(ctx, tok.ID, u.now()); err != nil {
			return err
		}
		return r.Refresh.Create(ctx, &entity.RefreshToken{
			AccountID:    acct.ID,
			TokenHash:    hash,
			FamilyID:     tok.FamilyID,
			PrevID:       &tok.ID,
			TokenVersion: acct.TokenVersion,
			IPAddress:    meta.IP,
			UserAgent:    meta.UserAgent,
			ExpiresAt:    refreshExp,
		})
	})
	if err != nil {
		return nil, fmt.Errorf("AuthUsecase.Refresh: rotate: %w", err)
	}

	access, accessExp, err := u.buildAccessToken(ctx, acct, []string{"pwd"})
	if err != nil {
		return nil, fmt.Errorf("AuthUsecase.Refresh: %w", err)
	}
	return &AuthOutput{
		Account:          acct,
		AccessToken:      access,
		AccessExpiresAt:  accessExp,
		RefreshToken:     raw,
		RefreshExpiresAt: refreshExp,
	}, nil
}

// Logout revokes the presented refresh token and denylists the current access
// token's jti for its remaining lifetime (spec §4 /auth/logout).
func (u *AuthUsecase) Logout(ctx context.Context, rawRefresh, jti string, accessExpiresAt time.Time) error {
	if rawRefresh != "" {
		tok, err := u.refresh.GetByHash(ctx, token.HashRefreshToken(rawRefresh))
		if err != nil && !errors.Is(err, repository.ErrNotFound) {
			return fmt.Errorf("AuthUsecase.Logout: %w", err)
		}
		if tok != nil {
			if err := u.refresh.Revoke(ctx, tok.ID); err != nil {
				return fmt.Errorf("AuthUsecase.Logout: %w", err)
			}
		}
	}
	return u.denylistAccessToken(ctx, jti, accessExpiresAt)
}

// LogoutAll revokes every active refresh token for the account and denylists
// the current access token.
func (u *AuthUsecase) LogoutAll(ctx context.Context, accountID uuid.UUID, jti string, accessExpiresAt time.Time) error {
	if err := u.refresh.RevokeAllForAccount(ctx, accountID); err != nil {
		return fmt.Errorf("AuthUsecase.LogoutAll: %w", err)
	}
	return u.denylistAccessToken(ctx, jti, accessExpiresAt)
}

func (u *AuthUsecase) denylistAccessToken(ctx context.Context, jti string, expiresAt time.Time) error {
	return denylistToken(ctx, u.codes, u.now(), jti, expiresAt)
}

func denylistToken(ctx context.Context, codes CodeStore, now time.Time, jti string, expiresAt time.Time) error {
	if jti == "" {
		return nil
	}
	ttl := expiresAt.Sub(now)
	if ttl <= 0 {
		return nil
	}
	if err := codes.Set(ctx, denylistKey(jti), "1", ttl); err != nil {
		return fmt.Errorf("denylistAccessToken: %w", err)
	}
	return nil
}

// IsTokenDenied reports whether an access token jti was denylisted by logout.
// Fails open (with a log line) so a Redis outage doesn't take down every
// authenticated request — consistent with D4's accepted 15-minute window.
func (u *AuthUsecase) IsTokenDenied(ctx context.Context, jti string) bool {
	v, err := u.codes.Get(ctx, denylistKey(jti))
	if err != nil {
		log.Printf("auth: denylist check failed (failing open): %v", err)
		return false
	}
	return v != ""
}

// ForgotPassword always reports success (§6.2). When the account exists, a
// single-use reset token (TTL 15m) is stored hashed and emailed as a link.
func (u *AuthUsecase) ForgotPassword(ctx context.Context, emailAddr string) error {
	acct, err := u.accounts.GetByEmail(ctx, strings.ToLower(strings.TrimSpace(emailAddr)))
	if errors.Is(err, repository.ErrNotFound) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("AuthUsecase.ForgotPassword: %w", err)
	}
	if acct.Status == entity.StatusBanned || acct.Status == entity.StatusDeleted {
		return nil
	}

	buf := make([]byte, 32)
	if _, err := rand.Read(buf); err != nil {
		return fmt.Errorf("AuthUsecase.ForgotPassword: %w", err)
	}
	raw := base64.RawURLEncoding.EncodeToString(buf)
	if err := u.codes.Set(ctx, resetKey(hashCode(raw)), acct.ID.String(), resetTokenTTL); err != nil {
		return fmt.Errorf("AuthUsecase.ForgotPassword: store: %w", err)
	}

	link := u.appURL + "/reset-password?token=" + raw
	if err := u.mail.Send(ctx, acct.Email, email.T(ctx, "Đặt lại mật khẩu Prova", "Reset your Prova password"),
		email.T(ctx,
			"Nhấn vào liên kết sau để đặt lại mật khẩu (hết hạn sau 15 phút):\n"+link+
				"\n\nNếu không phải bạn yêu cầu, hãy bỏ qua email này.",
			"Open this link to reset your password (expires in 15 minutes):\n"+link+
				"\n\nIf you did not request this, ignore this email.")); err != nil {
		return fmt.Errorf("AuthUsecase.ForgotPassword: mail: %w", err)
	}
	return nil
}

// ResetPassword consumes the single-use token, sets the new argon2id hash and
// revokes every refresh token of the account (spec §4 /auth/reset-password).
func (u *AuthUsecase) ResetPassword(ctx context.Context, rawToken, newPassword string) error {
	if err := appcrypto.ValidatePassword(newPassword); err != nil {
		return fmt.Errorf("AuthUsecase.ResetPassword: %w", err)
	}
	idStr, err := u.codes.GetDel(ctx, resetKey(hashCode(rawToken)))
	if err != nil {
		return fmt.Errorf("AuthUsecase.ResetPassword: %w", err)
	}
	if idStr == "" {
		return ErrInvalidToken
	}
	accountID, err := uuid.Parse(idStr)
	if err != nil {
		return fmt.Errorf("AuthUsecase.ResetPassword: parse id: %w", err)
	}

	hash, err := appcrypto.HashPassword(newPassword)
	if err != nil {
		return fmt.Errorf("AuthUsecase.ResetPassword: %w", err)
	}
	err = u.tx.WithinTx(ctx, func(r repository.Repos) error {
		if err := r.Accounts.UpdatePasswordHash(ctx, accountID, hash); err != nil {
			return err
		}
		if err := r.Accounts.SetFailedLogin(ctx, accountID, 0, nil); err != nil {
			return err
		}
		if err := r.Refresh.RevokeAllForAccount(ctx, accountID); err != nil {
			return err
		}
		return r.Outbox.Insert(ctx, "auth.password.changed", map[string]any{
			"account_id": accountID, "at": u.now(),
		})
	})
	if err != nil {
		return fmt.Errorf("AuthUsecase.ResetPassword: %w", err)
	}
	u.enqueueAudit(accountID, "password.reset", SessionMeta{}, "")
	return nil
}

// issueSession creates a brand-new refresh family plus an access token.
func (u *AuthUsecase) issueSession(ctx context.Context, acct *entity.Account, amr []string, meta SessionMeta) (*AuthOutput, error) {
	access, accessExp, err := u.buildAccessToken(ctx, acct, amr)
	if err != nil {
		return nil, err
	}
	raw, hash, err := token.GenerateRefreshToken()
	if err != nil {
		return nil, fmt.Errorf("issueSession: %w", err)
	}
	refreshExp := u.now().Add(u.refreshTTL)
	if err := u.refresh.Create(ctx, &entity.RefreshToken{
		AccountID:    acct.ID,
		TokenHash:    hash,
		TokenVersion: acct.TokenVersion,
		IPAddress:    meta.IP,
		UserAgent:    meta.UserAgent,
		ExpiresAt:    refreshExp,
	}); err != nil {
		return nil, fmt.Errorf("issueSession: persist refresh: %w", err)
	}
	return &AuthOutput{
		Account:          acct,
		AccessToken:      access,
		AccessExpiresAt:  accessExp,
		RefreshToken:     raw,
		RefreshExpiresAt: refreshExp,
	}, nil
}

// buildAccessToken loads roles + permissions and signs the access JWT.
func (u *AuthUsecase) buildAccessToken(ctx context.Context, acct *entity.Account, amr []string) (string, time.Time, error) {
	roles, err := u.rbac.AccountRoles(ctx, acct.ID)
	if err != nil {
		return "", time.Time{}, fmt.Errorf("buildAccessToken: roles: %w", err)
	}
	perms, err := u.rbac.AccountPermissionCodes(ctx, acct.ID)
	if err != nil {
		return "", time.Time{}, fmt.Errorf("buildAccessToken: perms: %w", err)
	}
	roleCodes := make([]string, 0, len(roles))
	for _, r := range roles {
		roleCodes = append(roleCodes, r.Code)
	}
	access, exp, err := u.tokens.IssueAccessToken(token.IssueInput{
		AccountID:    acct.ID,
		Username:     acct.Username,
		Roles:        roleCodes,
		Permissions:  perms,
		TokenVersion: acct.TokenVersion,
		AMR:          amr,
		Wallet:       strings.ToLower(acct.PrimaryWallet),
	})
	if err != nil {
		return "", time.Time{}, fmt.Errorf("buildAccessToken: %w", err)
	}
	return access, exp, nil
}

// emitEvent writes a non-critical event to the outbox outside a transaction;
// failures are logged, never surfaced.
func (u *AuthUsecase) emitEvent(ctx context.Context, routingKey string, payload map[string]any) {
	if u.outbox == nil {
		return
	}
	if err := u.outbox.Insert(ctx, routingKey, payload); err != nil {
		log.Printf("auth: outbox insert %s failed: %v", routingKey, err)
	}
}

func (u *AuthUsecase) enqueueAudit(accountID uuid.UUID, action string, meta SessionMeta, detail string) {
	if u.audit == nil {
		return
	}
	id := accountID
	u.audit.Enqueue(entity.AuditLog{
		AccountID: &id,
		Action:    action,
		IPAddress: meta.IP,
		UserAgent: meta.UserAgent,
		Metadata:  metadataJSON(detail),
	})
}

func metadataJSON(detail string) []byte {
	if detail == "" {
		return nil
	}
	b, _ := json.Marshal(map[string]string{"detail": detail})
	return b
}

// hashCode is the SHA-256 hex of a short-lived code (OTP / reset token) —
// never store those in plaintext (spec §2.7).
func hashCode(code string) string {
	sum := sha256.Sum256([]byte(code))
	return hex.EncodeToString(sum[:])
}
