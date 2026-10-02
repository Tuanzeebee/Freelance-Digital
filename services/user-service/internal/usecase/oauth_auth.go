package usecase

// OAuth login (01_AUTH_WALLET.md auth-4; Google, GitHub — ADR-005). Linking
// rules per decision D3: an incoming provider identity auto-links to an
// existing account ONLY when the provider asserts a verified email — the
// standard mitigation for the
// "pre-hijacking" account-takeover class. Unverified emails are refused.

import (
	"context"
	"errors"
	"fmt"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/oauth"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/repository"
)

var (
	ErrOAuthNotConfigured   = errors.New("oauth provider not configured")
	ErrOAuthEmailUnverified = errors.New("oauth email not verified by provider")
	ErrOAuthExchangeFailed  = errors.New("oauth code exchange failed")
)

// oauthProvider returns the configured provider for name, or
// ErrOAuthNotConfigured for unknown / credential-less providers.
func (u *AuthUsecase) oauthProvider(name string) (oauth.Provider, error) {
	p, ok := u.oauthProviders[name]
	if !ok || p == nil || !p.Configured() {
		return nil, ErrOAuthNotConfigured
	}
	return p, nil
}

// OAuthStart returns the provider consent URL plus the state and PKCE
// verifier the handler must stash in httpOnly cookies (spec §4).
func (u *AuthUsecase) OAuthStart(ctx context.Context, provider string) (authURL, state, verifier string, err error) {
	p, err := u.oauthProvider(provider)
	if err != nil {
		return "", "", "", err
	}
	state, verifier, challenge, err := oauth.GeneratePKCE()
	if err != nil {
		return "", "", "", fmt.Errorf("AuthUsecase.OAuthStart: %w", err)
	}
	return p.AuthURL(state, challenge), state, verifier, nil
}

// OAuthCallback exchanges the code and logs the identity in:
//   - known (provider, sub)      → login to the linked account
//   - unknown sub, verified email of an existing account → auto-link (D3)
//   - unknown sub, verified email, no account            → create account
//   - email missing or unverified                        → refuse
//
// Every path that mints tokens runs guardAccountLoginable (§6.3).
func (u *AuthUsecase) OAuthCallback(ctx context.Context, provider, code, codeVerifier string, meta SessionMeta) (*AuthOutput, error) {
	p, err := u.oauthProvider(provider)
	if err != nil {
		return nil, err
	}
	identity, err := p.Exchange(ctx, code, codeVerifier)
	if err != nil {
		return nil, fmt.Errorf("%w: %v", ErrOAuthExchangeFailed, err)
	}

	// Known identity → straight login.
	link, err := u.oauthRepo.GetByProviderUID(ctx, identity.Provider, identity.Sub)
	if err == nil {
		acct, err := u.accounts.GetByID(ctx, link.AccountID)
		if err != nil {
			return nil, fmt.Errorf("AuthUsecase.OAuthCallback: %w", err)
		}
		return u.finishOAuthLogin(ctx, acct, identity.Provider, meta)
	}
	if !errors.Is(err, repository.ErrNotFound) {
		return nil, fmt.Errorf("AuthUsecase.OAuthCallback: %w", err)
	}

	// D3: never trust an unverified email for linking or account creation.
	if identity.Email == "" || !identity.EmailVerified {
		return nil, ErrOAuthEmailUnverified
	}
	link = &entity.OAuthIdentity{Provider: identity.Provider, ProviderUID: identity.Sub, Email: identity.Email}

	acct, err := u.accounts.GetByEmail(ctx, identity.Email)
	switch {
	case err == nil:
		// Auto-link to the existing account — but only if it may log in at all.
		if err := u.guardAccountLoginable(acct); err != nil {
			return nil, err
		}
		link.AccountID = acct.ID
		if err := u.tx.WithinTx(ctx, func(r repository.Repos) error {
			return r.OAuth.Insert(ctx, link)
		}); err != nil && !errors.Is(err, repository.ErrDuplicate) {
			return nil, fmt.Errorf("AuthUsecase.OAuthCallback: link: %w", err)
		}
		u.enqueueAudit(acct.ID, "oauth.linked", meta, identity.Provider+" sub linked to existing account")
		return u.finishOAuthLogin(ctx, acct, identity.Provider, meta)

	case errors.Is(err, repository.ErrNotFound):
		acct, err := u.registerVerifiedAccount(ctx, identity.Email, identity.Name, link)
		if err != nil {
			return nil, fmt.Errorf("AuthUsecase.OAuthCallback: %w", err)
		}
		u.enqueueAudit(acct.ID, "oauth.registered", meta, identity.Provider)
		return u.issueSession(ctx, acct, []string{"oauth"}, meta)

	default:
		return nil, fmt.Errorf("AuthUsecase.OAuthCallback: %w", err)
	}
}

// finishOAuthLogin gates the account and mints the session. TOTP is NOT
// demanded here: the provider already enforces its own second factor, and the
// spec wires MFA to the password flow only.
func (u *AuthUsecase) finishOAuthLogin(ctx context.Context, acct *entity.Account, provider string, meta SessionMeta) (*AuthOutput, error) {
	if err := u.guardAccountLoginable(acct); err != nil {
		return nil, err
	}
	if err := u.accounts.UpdateLastLogin(ctx, acct.ID, u.now()); err != nil {
		return nil, fmt.Errorf("finishOAuthLogin: %w", err)
	}
	u.emitEvent(ctx, "auth.login.succeeded", map[string]any{
		"account_id": acct.ID, "method": "oauth", "provider": provider, "ip": meta.IP, "at": u.now(),
	})
	u.enqueueAudit(acct.ID, "login.success", meta, "oauth "+provider)
	return u.issueSession(ctx, acct, []string{"oauth"}, meta)
}
