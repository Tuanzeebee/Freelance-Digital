package usecase

import (
	"context"
	"errors"
	"fmt"
	"log"
	"net/url"
	"slices"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/oauthsrv"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/repository"
)

// Consent errors (ADR-060 §6.6).
var (
	ErrConsentNotFound      = errors.New("authorization request not found or expired")
	ErrConsentDone          = errors.New("authorization request already decided")
	ErrConsentScopes        = errors.New("choose at least one of the requested permissions")
	ErrConsentAccount       = errors.New("this account cannot connect apps")
	ErrConsentStaff         = errors.New("staff and admin accounts cannot connect AI apps: use a regular account")
	ErrMFAStepUpRequired    = errors.New("enter your authenticator code to connect this app")
	ErrConnectedAppNotFound = errors.New("connected app not found")
)

// ConsentView is what the consent page shows.
type ConsentView struct {
	ClientName   string    `json:"client_name"`
	VerifiedHost *string   `json:"verified_host"`
	RedirectHost string    `json:"redirect_host"`
	Scopes       []string  `json:"scopes"`
	ExpiresAt    time.Time `json:"expires_at"`
	MFARequired  bool      `json:"mfa_required"`
}

// ConsentDecision is the page's answer.
type ConsentDecision struct {
	Decision string   `json:"decision"` // approve | deny
	Scopes   []string `json:"scopes"`
	MFACode  string   `json:"mfa_code"`
}

// ConnectedApp is one row of the connected-apps page.
type ConnectedApp struct {
	GrantID      uuid.UUID  `json:"grant_id"`
	ClientName   string     `json:"client_name"`
	VerifiedHost *string    `json:"verified_host"`
	Scopes       []string   `json:"scopes"`
	CreatedAt    time.Time  `json:"created_at"`
	LastUsedAt   *time.Time `json:"last_used_at"`
}

// StepUpper checks a second factor.
type StepUpper interface {
	StepUp(ctx context.Context, accountID uuid.UUID, code string, meta SessionMeta) error
}

// OAuthConsentUsecase approves or denies MCP connections and manages connected apps.
type OAuthConsentUsecase struct {
	Repo     repository.OAuthServerRepository
	Tx       repository.Tx
	Accounts interface {
		GetByID(ctx context.Context, id uuid.UUID) (*entity.Account, error)
	}
	// Roles refuses staff accounts (oauthsrv.StaffRoles): admins and moderators never connect apps.
	Roles    oauthsrv.RoleReader
	MFA      StepUpper
	Callback func(authRequestID string) string
	Now      func() time.Time
}

func (u *OAuthConsentUsecase) now() time.Time {
	if u.Now != nil {
		return u.Now().UTC()
	}
	return time.Now().UTC()
}

// verifiedHost is the metadata document's host for CIMD clients; DCR clients are unverified.
func verifiedHost(c *entity.OAuthClient) *string {
	if c == nil || c.Kind != entity.OAuthClientCIMD {
		return nil
	}
	if u, err := url.Parse(c.ClientID); err == nil {
		h := u.Hostname()
		return &h
	}
	return nil
}

func (u *OAuthConsentUsecase) pending(ctx context.Context, id string) (*entity.OAuthAuthRequest, error) {
	uid, err := uuid.Parse(id)
	if err != nil {
		return nil, ErrConsentNotFound
	}
	r, err := u.Repo.AuthRequest(ctx, uid)
	if errors.Is(err, repository.ErrNotFound) {
		return nil, ErrConsentNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("OAuthConsentUsecase.pending: %w", err)
	}
	if !u.now().Before(r.ExpiresAt) {
		return nil, ErrConsentNotFound
	}
	if r.Done {
		return nil, ErrConsentDone
	}
	return r, nil
}

func (u *OAuthConsentUsecase) account(ctx context.Context, id uuid.UUID) (*entity.Account, error) {
	a, err := u.Accounts.GetByID(ctx, id)
	if err != nil {
		return nil, fmt.Errorf("OAuthConsentUsecase.account: %w", err)
	}
	if !oauthsrv.AccountUsable(a, u.now()) {
		return nil, ErrConsentAccount
	}
	if u.Roles == nil {
		return nil, errors.New("OAuthConsentUsecase.account: no role reader")
	}
	roles, err := u.Roles.AccountRoles(ctx, id)
	if err != nil {
		return nil, fmt.Errorf("OAuthConsentUsecase.account: %w", err)
	}
	if oauthsrv.HasStaffRole(roles) {
		return nil, ErrConsentStaff
	}
	return a, nil
}

// View returns what the consent page needs.
func (u *OAuthConsentUsecase) View(ctx context.Context, accountID uuid.UUID, id string) (*ConsentView, error) {
	acct, err := u.account(ctx, accountID)
	if err != nil {
		return nil, err
	}
	r, err := u.pending(ctx, id)
	if err != nil {
		return nil, err
	}
	c, err := u.Repo.ClientByClientID(ctx, r.ClientID)
	if err != nil {
		return nil, fmt.Errorf("OAuthConsentUsecase.View: %w", err)
	}
	redirect, _ := url.Parse(r.RedirectURI)
	return &ConsentView{ClientName: c.Name, VerifiedHost: verifiedHost(c), RedirectHost: redirect.Hostname(),
		Scopes: r.Scopes, ExpiresAt: r.ExpiresAt, MFARequired: acct.TOTPEnabled}, nil
}

// Decide approves (returning op's callback URL) or denies (returning the client's
// redirect URI with error=access_denied).
func (u *OAuthConsentUsecase) Decide(ctx context.Context, accountID uuid.UUID, id string, d ConsentDecision, meta SessionMeta) (string, error) {
	acct, err := u.account(ctx, accountID)
	if err != nil {
		return "", err
	}
	r, err := u.pending(ctx, id)
	if err != nil {
		return "", err
	}
	if d.Decision == "deny" {
		if err := u.Repo.DeleteAuthRequest(ctx, r.ID); err != nil {
			return "", fmt.Errorf("OAuthConsentUsecase.Decide: %w", err)
		}
		return denyURL(r), nil
	}
	if d.Decision != "approve" {
		return "", ErrConsentScopes
	}
	scopes := []string{}
	for _, s := range d.Scopes {
		if !slices.Contains(r.Scopes, s) {
			return "", ErrConsentScopes
		}
		if !slices.Contains(scopes, s) {
			scopes = append(scopes, s)
		}
	}
	if len(scopes) == 0 {
		return "", ErrConsentScopes
	}
	if acct.TOTPEnabled {
		if d.MFACode == "" {
			return "", ErrMFAStepUpRequired
		}
		if err := u.MFA.StepUp(ctx, accountID, d.MFACode, meta); err != nil {
			return "", err
		}
	}
	now := u.now()
	err = u.Tx.WithinTx(ctx, func(tx repository.Repos) error {
		locked, err := tx.OAuthServer.AuthRequestForUpdate(ctx, r.ID)
		if err != nil {
			return ErrConsentNotFound
		}
		if locked.Done {
			return ErrConsentDone
		}
		grant, err := tx.OAuthServer.UpsertGrant(ctx, accountID, r.ClientID, scopes, now)
		if err != nil {
			return err
		}
		if err := tx.OAuthServer.ApproveAuthRequest(ctx, r.ID, accountID, grant, scopes, now); err != nil {
			return ErrConsentNotFound
		}
		return nil
	})
	if err != nil {
		if errors.Is(err, ErrConsentNotFound) || errors.Is(err, ErrConsentDone) {
			return "", err
		}
		return "", fmt.Errorf("OAuthConsentUsecase.Decide: %w", err)
	}
	return u.Callback(r.ID.String()), nil
}

func denyURL(r *entity.OAuthAuthRequest) string {
	u, err := url.Parse(r.RedirectURI)
	if err != nil {
		return r.RedirectURI
	}
	q := u.Query()
	q.Set("error", "access_denied")
	if r.State != "" {
		q.Set("state", r.State)
	}
	u.RawQuery = q.Encode()
	return u.String()
}

// Apps lists the account's connected apps.
func (u *OAuthConsentUsecase) Apps(ctx context.Context, accountID uuid.UUID) ([]ConnectedApp, error) {
	gs, err := u.Repo.GrantsByAccount(ctx, accountID)
	if err != nil {
		return nil, fmt.Errorf("OAuthConsentUsecase.Apps: %w", err)
	}
	out := make([]ConnectedApp, 0, len(gs))
	for _, g := range gs {
		var host *string
		if g.ClientKind == entity.OAuthClientCIMD {
			host = verifiedHost(&entity.OAuthClient{ClientID: g.ClientID, Kind: g.ClientKind})
		}
		out = append(out, ConnectedApp{GrantID: g.ID, ClientName: g.ClientName, VerifiedHost: host, Scopes: g.Scopes,
			CreatedAt: g.CreatedAt, LastUsedAt: g.LastUsedAt})
	}
	return out, nil
}

// RevokeApp disconnects an app: the grant and every refresh family it has, in one transaction.
func (u *OAuthConsentUsecase) RevokeApp(ctx context.Context, accountID, grantID uuid.UUID) error {
	err := u.Tx.WithinTx(ctx, func(tx repository.Repos) error {
		ok, err := tx.OAuthServer.RevokeGrant(ctx, grantID, accountID, u.now())
		if err != nil {
			return err
		}
		if !ok {
			return ErrConnectedAppNotFound
		}
		_, err = tx.OAuthServer.RevokeFamiliesOfGrant(ctx, grantID)
		return err
	})
	if err != nil && !errors.Is(err, ErrConnectedAppNotFound) {
		return fmt.Errorf("OAuthConsentUsecase.RevokeApp: %w", err)
	}
	return err
}

// Sweep removes expired authorization requests and DCR clients unused for 30 days.
func (u *OAuthConsentUsecase) Sweep(ctx context.Context) error {
	now := u.now()
	if _, err := u.Repo.DeleteExpiredAuthRequests(ctx, now); err != nil {
		return fmt.Errorf("OAuthConsentUsecase.Sweep: %w", err)
	}
	if _, err := u.Repo.DeleteUnusedDCRClients(ctx, now.Add(-30*24*time.Hour)); err != nil {
		return fmt.Errorf("OAuthConsentUsecase.Sweep: %w", err)
	}
	return nil
}

// RunSweep runs Sweep hourly until ctx ends.
func (u *OAuthConsentUsecase) RunSweep(ctx context.Context) {
	t := time.NewTicker(time.Hour)
	defer t.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-t.C:
			if err := u.Sweep(ctx); err != nil {
				log.Printf("oauth sweep: %v", err)
			}
		}
	}
}
