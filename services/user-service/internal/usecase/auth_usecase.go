package usecase

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/repository"
)

// Errors returned by AuthUsecase that handlers can map to HTTP statuses.
var (
	ErrInvalidCredentials = errors.New("invalid credentials")
	ErrAccountBanned      = errors.New("account banned")
	ErrEmailTaken         = errors.New("email already registered")
	ErrUsernameTaken      = errors.New("username already taken")
	ErrInvalidToken       = errors.New("invalid or expired token")
)

// RegisterInput is the canonical signup payload (email + password).
type RegisterInput struct {
	Username    string
	Email       string
	Password    string
	DisplayName string
}

// AuthOutput bundles what handlers return to the client on login / refresh.
type AuthOutput struct {
	Account            *entity.Account `json:"account"`
	AccessToken        string          `json:"access_token"`
	AccessExpiresAt    time.Time       `json:"access_expires_at"`
	RefreshToken       string          `json:"refresh_token"`
	RefreshExpiresAt   time.Time       `json:"refresh_expires_at"`
}

// AuthUsecase wires together account, refresh-token, and RBAC repositories.
type AuthUsecase struct {
	accounts      repository.AccountRepository
	refresh       repository.RefreshTokenRepository
	rbac          repository.RBACRepository
	tokens        *TokenService
	bcryptCost    int
	refreshTTL    time.Duration
	defaultRole   string
}

// NewAuthUsecase constructs an AuthUsecase. defaultRole is the role assigned
// to new accounts on registration (e.g. "FREELANCER" — empty string disables).
func NewAuthUsecase(
	accounts repository.AccountRepository,
	refresh repository.RefreshTokenRepository,
	rbac repository.RBACRepository,
	tokens *TokenService,
	bcryptCost int,
	refreshTTL time.Duration,
	defaultRole string,
) *AuthUsecase {
	return &AuthUsecase{
		accounts:    accounts,
		refresh:     refresh,
		rbac:        rbac,
		tokens:      tokens,
		bcryptCost:  bcryptCost,
		refreshTTL:  refreshTTL,
		defaultRole: defaultRole,
	}
}

// Register creates a new account, assigns the default role, and issues the
// initial token pair. Idempotency is NOT guaranteed at this layer; the unique
// constraints on email/username surface as ErrEmailTaken / ErrUsernameTaken.
func (u *AuthUsecase) Register(ctx context.Context, in RegisterInput) (*AuthOutput, error) {
	email := strings.ToLower(strings.TrimSpace(in.Email))
	username := strings.ToLower(strings.TrimSpace(in.Username))
	if email == "" || username == "" || in.Password == "" {
		return nil, fmt.Errorf("AuthUsecase.Register: %w: missing fields", ErrInvalidCredentials)
	}
	if len(in.Password) < 8 {
		return nil, fmt.Errorf("AuthUsecase.Register: %w: password too short", ErrInvalidCredentials)
	}

	if existing, err := u.accounts.GetByEmail(ctx, email); err == nil && existing != nil {
		return nil, ErrEmailTaken
	} else if err != nil && !errors.Is(err, repository.ErrNotFound) {
		return nil, fmt.Errorf("AuthUsecase.Register: check email: %w", err)
	}
	if existing, err := u.accounts.GetByUsername(ctx, username); err == nil && existing != nil {
		return nil, ErrUsernameTaken
	} else if err != nil && !errors.Is(err, repository.ErrNotFound) {
		return nil, fmt.Errorf("AuthUsecase.Register: check username: %w", err)
	}

	hash, err := HashPassword(in.Password, u.bcryptCost)
	if err != nil {
		return nil, fmt.Errorf("AuthUsecase.Register: %w", err)
	}

	acct := &entity.Account{
		ID:           uuid.New(),
		Username:     username,
		Email:        email,
		PasswordHash: hash,
		DisplayName:  in.DisplayName,
	}
	if err := u.accounts.Create(ctx, acct); err != nil {
		return nil, fmt.Errorf("AuthUsecase.Register: %w", err)
	}

	if u.defaultRole != "" {
		role, err := u.rbac.GetRoleByCode(ctx, u.defaultRole)
		if err == nil && role != nil {
			if err := u.rbac.AssignRole(ctx, acct.ID, role.ID, nil); err != nil {
				return nil, fmt.Errorf("AuthUsecase.Register: assign default role: %w", err)
			}
		}
	}

	return u.issueTokens(ctx, acct)
}

// LoginWithPassword authenticates by email + password.
func (u *AuthUsecase) LoginWithPassword(ctx context.Context, email, password string) (*AuthOutput, error) {
	acct, err := u.accounts.GetByEmail(ctx, strings.ToLower(strings.TrimSpace(email)))
	if errors.Is(err, repository.ErrNotFound) {
		return nil, ErrInvalidCredentials
	}
	if err != nil {
		return nil, fmt.Errorf("AuthUsecase.LoginWithPassword: %w", err)
	}
	if acct.PasswordHash == "" {
		return nil, ErrInvalidCredentials
	}
	if err := VerifyPassword(acct.PasswordHash, password); err != nil {
		return nil, ErrInvalidCredentials
	}
	if acct.IsBanned || acct.OnChainBanned {
		return nil, ErrAccountBanned
	}
	if err := u.accounts.UpdateLastLogin(ctx, acct.ID, time.Now().UTC()); err != nil {
		return nil, fmt.Errorf("AuthUsecase.LoginWithPassword: %w", err)
	}
	return u.issueTokens(ctx, acct)
}

// Refresh consumes the given refresh token (rotation) and returns a new pair.
// The old token is revoked atomically with the new one being created.
func (u *AuthUsecase) Refresh(ctx context.Context, rawRefresh string) (*AuthOutput, error) {
	hash := HashRefreshToken(rawRefresh)
	tok, err := u.refresh.GetByHash(ctx, hash)
	if errors.Is(err, repository.ErrNotFound) {
		return nil, ErrInvalidToken
	}
	if err != nil {
		return nil, fmt.Errorf("AuthUsecase.Refresh: %w", err)
	}
	if tok.RevokedAt != nil || time.Now().After(tok.ExpiresAt) {
		return nil, ErrInvalidToken
	}
	acct, err := u.accounts.GetByID(ctx, tok.AccountID)
	if err != nil {
		return nil, fmt.Errorf("AuthUsecase.Refresh: %w", err)
	}
	if acct.IsBanned || acct.OnChainBanned {
		return nil, ErrAccountBanned
	}
	if err := u.refresh.Revoke(ctx, tok.ID); err != nil {
		return nil, fmt.Errorf("AuthUsecase.Refresh: revoke old: %w", err)
	}
	return u.issueTokens(ctx, acct)
}

// Logout revokes a refresh token (does NOT touch any short-lived access JWT).
func (u *AuthUsecase) Logout(ctx context.Context, rawRefresh string) error {
	hash := HashRefreshToken(rawRefresh)
	tok, err := u.refresh.GetByHash(ctx, hash)
	if errors.Is(err, repository.ErrNotFound) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("AuthUsecase.Logout: %w", err)
	}
	if err := u.refresh.Revoke(ctx, tok.ID); err != nil {
		return fmt.Errorf("AuthUsecase.Logout: %w", err)
	}
	return nil
}

// LogoutAll revokes every active refresh token for the account.
func (u *AuthUsecase) LogoutAll(ctx context.Context, accountID uuid.UUID) error {
	if err := u.refresh.RevokeAllForAccount(ctx, accountID); err != nil {
		return fmt.Errorf("AuthUsecase.LogoutAll: %w", err)
	}
	return nil
}

// issueTokens loads the account's roles + permissions and issues an access +
// refresh token pair. The refresh token is persisted as a SHA-256 hash.
func (u *AuthUsecase) issueTokens(ctx context.Context, acct *entity.Account) (*AuthOutput, error) {
	roles, err := u.rbac.AccountRoles(ctx, acct.ID)
	if err != nil {
		return nil, fmt.Errorf("AuthUsecase.issueTokens: roles: %w", err)
	}
	perms, err := u.rbac.AccountPermissionCodes(ctx, acct.ID)
	if err != nil {
		return nil, fmt.Errorf("AuthUsecase.issueTokens: perms: %w", err)
	}
	roleCodes := make([]string, 0, len(roles))
	for _, r := range roles {
		roleCodes = append(roleCodes, r.Code)
	}
	access, accessExp, err := u.tokens.IssueAccessToken(acct.ID, acct.Username, roleCodes, perms)
	if err != nil {
		return nil, fmt.Errorf("AuthUsecase.issueTokens: access: %w", err)
	}
	raw, hash, err := GenerateRefreshToken()
	if err != nil {
		return nil, fmt.Errorf("AuthUsecase.issueTokens: refresh: %w", err)
	}
	refreshExp := time.Now().UTC().Add(u.refreshTTL)
	if err := u.refresh.Create(ctx, &entity.RefreshToken{
		AccountID: acct.ID,
		TokenHash: hash,
		ExpiresAt: refreshExp,
	}); err != nil {
		return nil, fmt.Errorf("AuthUsecase.issueTokens: persist refresh: %w", err)
	}
	return &AuthOutput{
		Account:          acct,
		AccessToken:      access,
		AccessExpiresAt:  accessExp,
		RefreshToken:     raw,
		RefreshExpiresAt: refreshExp,
	}, nil
}
