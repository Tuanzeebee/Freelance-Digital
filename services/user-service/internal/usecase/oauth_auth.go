package usecase

// Google OAuth login (01_AUTH_WALLET.md auth-4). Linking rules per decision
// D3: an incoming Google identity auto-links to an existing account ONLY when
// Google asserts email_verified — the standard mitigation for the
// "pre-hijacking" account-takeover class. Unverified emails are refused.

import (
	"context"
	"errors"
	"fmt"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/oauth"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/repository"
)

var (
	ErrOAuthNotConfigured   = errors.New("oauth provider not configured")
	ErrOAuthEmailUnverified = errors.New("oauth email not verified by provider")
	ErrOAuthExchangeFailed  = errors.New("oauth code exchange failed")
)

// OAuthGoogleStart returns the Google consent URL plus the state and PKCE
// verifier the handler must stash in httpOnly cookies (spec §4).
func (u *AuthUsecase) OAuthGoogleStart(ctx context.Context) (authURL, state, verifier string, err error) {
	if u.oauthProvider == nil || !u.oauthProvider.Configured() {
		return "", "", "", ErrOAuthNotConfigured
	}
	state, verifier, challenge, err := oauth.GeneratePKCE()
	if err != nil {
		return "", "", "", fmt.Errorf("AuthUsecase.OAuthGoogleStart: %w", err)
	}
	return u.oauthProvider.AuthURL(state, challenge), state, verifier, nil
}

// OAuthGoogleCallback exchanges the code and logs the identity in:
//   - known (provider, sub)      → login to the linked account
//   - unknown sub, verified email of an existing account → auto-link (D3)
//   - unknown sub, verified email, no account            → create account
//   - email missing or unverified                        → refuse
//
// Every path that mints tokens runs guardAccountLoginable (§6.3).
func (u *AuthUsecase) OAuthGoogleCallback(ctx context.Context, code, codeVerifier string, meta SessionMeta) (*AuthOutput, error) {
	if u.oauthProvider == nil || !u.oauthProvider.Configured() {
		return nil, ErrOAuthNotConfigured
	}
	identity, err := u.oauthProvider.Exchange(ctx, code, codeVerifier)
	if err != nil {
		return nil, fmt.Errorf("%w: %v", ErrOAuthExchangeFailed, err)
	}

	// Known identity → straight login.
	link, err := u.oauthRepo.GetByProviderUID(ctx, identity.Provider, identity.Sub)
	if err == nil {
		acct, err := u.accounts.GetByID(ctx, link.AccountID)
		if err != nil {
			return nil, fmt.Errorf("AuthUsecase.OAuthGoogleCallback: %w", err)
		}
		return u.finishOAuthLogin(ctx, acct, meta)
	}
	if !errors.Is(err, repository.ErrNotFound) {
		return nil, fmt.Errorf("AuthUsecase.OAuthGoogleCallback: %w", err)
	}

	// D3: never trust an unverified email for linking or account creation.
	if identity.Email == "" || !identity.EmailVerified {
		return nil, ErrOAuthEmailUnverified
	}

	acct, err := u.accounts.GetByEmail(ctx, identity.Email)
	switch {
	case err == nil:
		// Auto-link to the existing account — but only if it may log in at all.
		if err := u.guardAccountLoginable(acct); err != nil {
			return nil, err
		}
		if err := u.tx.WithinTx(ctx, func(r repository.Repos) error {
			return r.OAuth.Insert(ctx, &entity.OAuthIdentity{
				AccountID:   acct.ID,
				Provider:    identity.Provider,
				ProviderUID: identity.Sub,
				Email:       identity.Email,
			})
		}); err != nil && !errors.Is(err, repository.ErrDuplicate) {
			return nil, fmt.Errorf("AuthUsecase.OAuthGoogleCallback: link: %w", err)
		}
		u.enqueueAudit(acct.ID, "oauth.linked", meta, "google sub linked to existing account")
		return u.finishOAuthLogin(ctx, acct, meta)

	case errors.Is(err, repository.ErrNotFound):
		acct, err := u.registerOAuthAccount(ctx, identity, meta)
		if err != nil {
			return nil, fmt.Errorf("AuthUsecase.OAuthGoogleCallback: %w", err)
		}
		return u.issueSession(ctx, acct, []string{"oauth"}, meta)

	default:
		return nil, fmt.Errorf("AuthUsecase.OAuthGoogleCallback: %w", err)
	}
}

// finishOAuthLogin gates the account and mints the session. TOTP is NOT
// demanded here: Google already enforces its own second factor, and the spec
// wires MFA to the password flow only.
func (u *AuthUsecase) finishOAuthLogin(ctx context.Context, acct *entity.Account, meta SessionMeta) (*AuthOutput, error) {
	if err := u.guardAccountLoginable(acct); err != nil {
		return nil, err
	}
	if err := u.accounts.UpdateLastLogin(ctx, acct.ID, u.now()); err != nil {
		return nil, fmt.Errorf("finishOAuthLogin: %w", err)
	}
	u.emitEvent(ctx, "auth.login.succeeded", map[string]any{
		"account_id": acct.ID, "method": "oauth", "ip": meta.IP, "at": u.now(),
	})
	u.enqueueAudit(acct.ID, "login.success", meta, "oauth google")
	return u.issueSession(ctx, acct, []string{"oauth"}, meta)
}

// registerOAuthAccount creates a fresh account for a Google-verified email:
// active immediately (Google did the email verification for us), default
// role, identity row and outbox event in one transaction.
func (u *AuthUsecase) registerOAuthAccount(ctx context.Context, identity *oauth.Identity, meta SessionMeta) (*entity.Account, error) {
	id, err := uuid.NewV7()
	if err != nil {
		return nil, fmt.Errorf("registerOAuthAccount: id: %w", err)
	}
	now := u.now()
	acct := &entity.Account{
		ID:              id,
		Email:           identity.Email,
		DisplayName:     identity.Name,
		Status:          entity.StatusActive,
		EmailVerifiedAt: &now,
		TokenVersion:    1,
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
		if err := r.OAuth.Insert(ctx, &entity.OAuthIdentity{
			AccountID:   acct.ID,
			Provider:    identity.Provider,
			ProviderUID: identity.Sub,
			Email:       identity.Email,
		}); err != nil {
			return fmt.Errorf("insert identity: %w", err)
		}
		return r.Outbox.Insert(ctx, "auth.account.registered", map[string]any{
			"account_id": acct.ID, "email": acct.Email, "role": u.defaultRole, "at": now,
		})
	})
	if err != nil {
		return nil, err
	}
	u.enqueueAudit(acct.ID, "oauth.registered", meta, "google")
	return acct, nil
}
