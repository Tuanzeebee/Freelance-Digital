package oauthsrv

import (
	"context"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"

	jose "github.com/go-jose/go-jose/v4"
	"github.com/google/uuid"
	"github.com/zitadel/oidc/v3/pkg/oidc"
	"github.com/zitadel/oidc/v3/pkg/op"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/repository"
)

// Lifetimes (spec §6.5, CLAUDE.md: access 15 min, refresh 7 days).
const (
	AccessTokenTTL   = 15 * time.Minute
	RefreshFamilyTTL = 7 * 24 * time.Hour
	AuthRequestTTL   = 10 * time.Minute
	MCPAudience      = "prova-mcp"
)

// nonPrivilegedRoles are the only roles an MCP token may carry; admin and staff roles never.
var nonPrivilegedRoles = []string{"CLIENT", "FREELANCER", "BOTH", "GUEST", "SANDBOX"}

// AccountReader loads accounts for claims and status checks.
type AccountReader interface {
	GetByID(ctx context.Context, id uuid.UUID) (*entity.Account, error)
}

// RoleReader loads an account's roles.
type RoleReader interface {
	AccountRoles(ctx context.Context, accountID uuid.UUID) ([]entity.Role, error)
}

// Auditor receives security events.
type Auditor interface {
	Enqueue(log entity.AuditLog)
}

// Storage implements op.Storage on Postgres. Prova's rules live here: S256-only PKCE,
// Prova scopes only, single-use codes, refresh rotation with family revocation on reuse.
type Storage struct {
	Repo       repository.OAuthServerRepository
	Tx         repository.Tx
	Accounts   AccountReader
	Roles      RoleReader
	CIMD       *CIMDResolver
	Audit      Auditor
	Key        *rsa.PrivateKey
	KeyID      string
	WebBaseURL string
	Now        func() time.Time
}

var _ op.Storage = (*Storage)(nil)
var _ op.CanGetPrivateClaimsFromRequest = (*Storage)(nil)

func (s *Storage) now() time.Time {
	if s.Now != nil {
		return s.Now().UTC()
	}
	return time.Now().UTC()
}

func hashToken(raw string) []byte {
	h := sha256.Sum256([]byte(raw))
	return h[:]
}

// StaffRoles may never connect an MCP app: an AI client acting under a staff identity is
// refused at consent, at token issuance and on every refresh, not just stripped of roles.
var StaffRoles = []string{"MODERATOR", "ADMIN", "SUPER_ADMIN"}

// HasStaffRole reports whether any role is a staff role.
func HasStaffRole(roles []entity.Role) bool {
	for _, r := range roles {
		if slices.Contains(StaffRoles, r.Code) {
			return true
		}
	}
	return false
}

// AccountUsable reports whether an account may approve or keep using a connection. It mirrors
// the login gate (guardAccountLoginable) for account state; the failed-login lockout is left out
// on purpose, so password guessing by someone else cannot cut a user's connected apps.
func AccountUsable(a *entity.Account, now time.Time) bool {
	if a == nil || a.DeletedAt != nil || a.DeletionRequestedAt != nil || a.OnChainBanned {
		return false
	}
	if a.IsBanned && (a.BanUntil == nil || a.BanUntil.After(now)) {
		return false
	}
	switch a.Status {
	case entity.StatusBanned, entity.StatusSuspended, entity.StatusDeleted, entity.StatusPendingVerification:
		return false
	}
	return true
}

// accountAllowed loads an account and refuses unusable and staff accounts. Inside a
// transaction, pass its repositories: a second connection can deadlock the pool.
func (s *Storage) accountAllowed(ctx context.Context, accounts AccountReader, rbac RoleReader, id uuid.UUID) (*entity.Account, []entity.Role, error) {
	acct, err := accounts.GetByID(ctx, id)
	if err != nil || !AccountUsable(acct, s.now()) {
		return nil, nil, errInvalidGrant
	}
	roles, err := rbac.AccountRoles(ctx, id)
	if err != nil {
		return nil, nil, fmt.Errorf("Storage.accountAllowed: %w", err)
	}
	if HasStaffRole(roles) {
		return nil, nil, errInvalidGrant
	}
	return acct, roles, nil
}

// FilterRoles keeps only non-privileged roles.
func FilterRoles(codes []string) []string {
	out := []string{}
	for _, c := range codes {
		if slices.Contains(nonPrivilegedRoles, c) {
			out = append(out, c)
		}
	}
	return out
}

func provaScopes(in []string) []string {
	out := []string{}
	for _, s := range in {
		if IsProvaScope(s) && !slices.Contains(out, s) {
			out = append(out, s)
		}
	}
	return out
}

// withOffline adds offline_access, which op needs to issue a refresh token. It is never
// shown to the user nor put in the access token's scope claim.
func withOffline(scopes []string) []string {
	return append(slices.Clone(scopes), oidc.ScopeOfflineAccess)
}

// --- auth requests

type authRequest struct{ e *entity.OAuthAuthRequest }

func (a *authRequest) GetID() string         { return a.e.ID.String() }
func (a *authRequest) GetACR() string        { return "" }
func (a *authRequest) GetAMR() []string      { return nil }
func (a *authRequest) GetAudience() []string { return []string{MCPAudience} }
func (a *authRequest) GetAuthTime() time.Time {
	if a.e.AuthTime != nil {
		return *a.e.AuthTime
	}
	return time.Time{}
}
func (a *authRequest) GetClientID() string { return a.e.ClientID }
func (a *authRequest) GetCodeChallenge() *oidc.CodeChallenge {
	return &oidc.CodeChallenge{Challenge: a.e.CodeChallenge, Method: oidc.CodeChallengeMethodS256}
}
func (a *authRequest) GetNonce() string                   { return a.e.Nonce }
func (a *authRequest) GetRedirectURI() string             { return a.e.RedirectURI }
func (a *authRequest) GetResponseType() oidc.ResponseType { return oidc.ResponseTypeCode }
func (a *authRequest) GetResponseMode() oidc.ResponseMode { return oidc.ResponseMode(a.e.ResponseMode) }
func (a *authRequest) GetScopes() []string {
	if a.e.Done {
		return withOffline(a.e.ApprovedScopes)
	}
	return a.e.Scopes
}
func (a *authRequest) GetState() string { return a.e.State }
func (a *authRequest) GetSubject() string {
	if a.e.AccountID != nil {
		return a.e.AccountID.String()
	}
	return ""
}
func (a *authRequest) Done() bool { return a.e.Done }

func (s *Storage) CreateAuthRequest(ctx context.Context, req *oidc.AuthRequest, _ string) (op.AuthRequest, error) {
	if req.CodeChallenge == "" || req.CodeChallengeMethod != oidc.CodeChallengeMethodS256 {
		return nil, oidc.ErrInvalidRequest().WithDescription("PKCE with code_challenge_method=S256 is required")
	}
	scopes := provaScopes(req.Scopes)
	if len(scopes) == 0 {
		return nil, oidc.ErrInvalidScope().WithDescription("request at least one of: %s", strings.Join(Scopes, " "))
	}
	now := s.now()
	e := &entity.OAuthAuthRequest{
		ID: uuid.New(), ClientID: req.ClientID, RedirectURI: req.RedirectURI, Scopes: scopes, State: req.State,
		Nonce: req.Nonce, ResponseMode: string(req.ResponseMode), CodeChallenge: req.CodeChallenge,
		CreatedAt: now, ExpiresAt: now.Add(AuthRequestTTL),
	}
	if err := s.Repo.InsertAuthRequest(ctx, e); err != nil {
		return nil, fmt.Errorf("Storage.CreateAuthRequest: %w", err)
	}
	return &authRequest{e}, nil
}

func (s *Storage) live(e *entity.OAuthAuthRequest, err error) (op.AuthRequest, error) {
	if err != nil {
		return nil, err
	}
	if !s.now().Before(e.ExpiresAt) {
		return nil, errors.New("auth request expired")
	}
	return &authRequest{e}, nil
}

func (s *Storage) AuthRequestByID(ctx context.Context, id string) (op.AuthRequest, error) {
	uid, err := uuid.Parse(id)
	if err != nil {
		return nil, errors.New("auth request not found")
	}
	return s.live(s.Repo.AuthRequest(ctx, uid))
}

func (s *Storage) AuthRequestByCode(ctx context.Context, code string) (op.AuthRequest, error) {
	return s.live(s.Repo.AuthRequestByCodeHash(ctx, hashToken(code)))
}

func (s *Storage) SaveAuthCode(ctx context.Context, id, code string) error {
	uid, err := uuid.Parse(id)
	if err != nil {
		return errors.New("auth request not found")
	}
	if err := s.Repo.SetAuthRequestCode(ctx, uid, hashToken(code)); err != nil {
		return fmt.Errorf("Storage.SaveAuthCode: %w", err)
	}
	return nil
}

func (s *Storage) DeleteAuthRequest(ctx context.Context, id string) error {
	uid, err := uuid.Parse(id)
	if err != nil {
		return nil
	}
	return s.Repo.DeleteAuthRequest(ctx, uid)
}

// --- refresh requests

type refreshRequest struct {
	tok       *entity.OAuthRefreshToken
	accountID uuid.UUID
	clientID  string
	scopes    []string
}

func (r *refreshRequest) GetAMR() []string       { return nil }
func (r *refreshRequest) GetAudience() []string  { return []string{MCPAudience} }
func (r *refreshRequest) GetAuthTime() time.Time { return r.tok.AuthTime }
func (r *refreshRequest) GetClientID() string    { return r.clientID }
func (r *refreshRequest) GetScopes() []string    { return withOffline(r.scopes) }
func (r *refreshRequest) GetSubject() string     { return r.accountID.String() }
func (r *refreshRequest) SetCurrentScopes(scopes []string) {
	r.scopes = provaScopes(scopes)
}

// errInvalidGrant is what every refused refresh answers; op turns it into invalid_grant.
var errInvalidGrant = errors.New("refresh token is not valid")

// reuse revokes a family after a rotated (or otherwise dead) token came back, in one transaction.
func (s *Storage) reuse(ctx context.Context, r repository.Repos, tok *entity.OAuthRefreshToken) error {
	if _, err := r.OAuthServer.RevokeFamily(ctx, tok.FamilyID); err != nil {
		return err
	}
	if s.Audit != nil {
		g, _ := r.OAuthServer.Grant(ctx, tok.GrantID)
		log := entity.AuditLog{Action: "oauth.refresh_reuse", ResourceType: "oauth_refresh_family",
			ResourceID: tok.FamilyID.String(), Status: entity.AuditStatusFailed}
		if g != nil {
			id := g.AccountID
			log.AccountID = &id
			log.Metadata = []byte(fmt.Sprintf(`{"client_id":%q}`, g.ClientID))
		}
		s.Audit.Enqueue(log)
	}
	return nil
}

// usableGrant loads the grant and checks it and its account are still allowed.
func (s *Storage) usableGrant(ctx context.Context, r repository.OAuthServerRepository, accounts AccountReader, rbac RoleReader, id uuid.UUID) (*entity.OAuthGrant, error) {
	g, err := r.Grant(ctx, id)
	if err != nil || g.RevokedAt != nil {
		return nil, errInvalidGrant
	}
	if _, _, err := s.accountAllowed(ctx, accounts, rbac, g.AccountID); err != nil {
		return nil, err
	}
	return g, nil
}

func (s *Storage) TokenRequestByRefreshToken(ctx context.Context, raw string) (op.RefreshTokenRequest, error) {
	tok, err := s.Repo.RefreshByHash(ctx, hashToken(raw))
	if err != nil {
		return nil, errInvalidGrant
	}
	if tok.Status == entity.RefreshRotated {
		if err := s.Tx.WithinTx(ctx, func(r repository.Repos) error { return s.reuse(ctx, r, tok) }); err != nil {
			return nil, fmt.Errorf("Storage.TokenRequestByRefreshToken: %w", err)
		}
		return nil, errInvalidGrant
	}
	if tok.Status != entity.RefreshActive || !s.now().Before(tok.FamilyExpiresAt) {
		return nil, errInvalidGrant
	}
	g, err := s.usableGrant(ctx, s.Repo, s.Accounts, s.Roles, tok.GrantID)
	if err != nil {
		return nil, err
	}
	return &refreshRequest{tok: tok, accountID: g.AccountID, clientID: g.ClientID, scopes: slices.Clone(tok.Scopes)}, nil
}

func newRefreshToken() (string, error) {
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return "prt_" + base64.RawURLEncoding.EncodeToString(b), nil
}

func (s *Storage) CreateAccessToken(ctx context.Context, req op.TokenRequest) (string, time.Time, error) {
	// Only reached when op issues no refresh token; consume the code anyway.
	if a, ok := req.(*authRequest); ok {
		used, err := s.Repo.ConsumeAuthRequest(ctx, a.e.ID)
		if err != nil {
			return "", time.Time{}, fmt.Errorf("Storage.CreateAccessToken: %w", err)
		}
		if !used {
			return "", time.Time{}, oidc.ErrInvalidGrant().WithDescription("authorization code already used")
		}
	}
	return uuid.NewString(), s.now().Add(AccessTokenTTL), nil
}

func (s *Storage) CreateAccessAndRefreshTokens(ctx context.Context, req op.TokenRequest, current string) (string, string, time.Time, error) {
	now := s.now()
	raw, err := newRefreshToken()
	if err != nil {
		return "", "", time.Time{}, fmt.Errorf("Storage.CreateAccessAndRefreshTokens: %w", err)
	}
	switch r := req.(type) {
	case *authRequest:
		err = s.Tx.WithinTx(ctx, func(tx repository.Repos) error {
			used, err := tx.OAuthServer.ConsumeAuthRequest(ctx, r.e.ID)
			if err != nil {
				return err
			}
			if !used || r.e.GrantID == nil {
				return oidc.ErrInvalidGrant().WithDescription("authorization code already used")
			}
			if _, err := s.usableGrant(ctx, tx.OAuthServer, tx.Accounts, tx.RBAC, *r.e.GrantID); err != nil {
				return oidc.ErrInvalidGrant()
			}
			if err := tx.OAuthServer.TouchGrant(ctx, *r.e.GrantID, now); err != nil {
				return err
			}
			return tx.OAuthServer.InsertRefresh(ctx, &entity.OAuthRefreshToken{GrantID: *r.e.GrantID, TokenHash: hashToken(raw),
				Status: entity.RefreshActive, Scopes: r.e.ApprovedScopes, AuthTime: r.GetAuthTime(),
				FamilyExpiresAt: now.Add(RefreshFamilyTTL), CreatedAt: now})
		})
	case *refreshRequest:
		reused := false
		err = s.Tx.WithinTx(ctx, func(tx repository.Repos) error {
			tok, err := tx.OAuthServer.RefreshByHashForUpdate(ctx, hashToken(current))
			if err != nil {
				return oidc.ErrInvalidGrant()
			}
			if tok.Status != entity.RefreshActive {
				// A concurrent request rotated it first: same as reuse.
				if tok.Status == entity.RefreshRotated {
					reused = true
					return s.reuse(ctx, tx, tok)
				}
				return oidc.ErrInvalidGrant()
			}
			if !now.Before(tok.FamilyExpiresAt) {
				return oidc.ErrInvalidGrant()
			}
			if _, err := s.usableGrant(ctx, tx.OAuthServer, tx.Accounts, tx.RBAC, tok.GrantID); err != nil {
				return oidc.ErrInvalidGrant()
			}
			if err := tx.OAuthServer.MarkRotated(ctx, tok.ID, now); err != nil {
				return err
			}
			if err := tx.OAuthServer.TouchGrant(ctx, tok.GrantID, now); err != nil {
				return err
			}
			parent := tok.ID
			return tx.OAuthServer.InsertRefresh(ctx, &entity.OAuthRefreshToken{FamilyID: tok.FamilyID, GrantID: tok.GrantID,
				TokenHash: hashToken(raw), ParentID: &parent, Status: entity.RefreshActive, Scopes: r.scopes,
				AuthTime: tok.AuthTime, FamilyExpiresAt: tok.FamilyExpiresAt, CreatedAt: now})
		})
		if err == nil && reused {
			err = oidc.ErrInvalidGrant()
		}
	default:
		err = oidc.ErrUnsupportedGrantType()
	}
	if err != nil {
		var oe *oidc.Error
		if errors.As(err, &oe) {
			return "", "", time.Time{}, oe
		}
		return "", "", time.Time{}, fmt.Errorf("Storage.CreateAccessAndRefreshTokens: %w", err)
	}
	return uuid.NewString(), raw, now.Add(AccessTokenTTL), nil
}

func (s *Storage) TerminateSession(context.Context, string, string) error { return nil }

// RevokeToken revokes a refresh token's family. Access tokens are JWTs that expire within
// 15 minutes, like web tokens; RFC 7009 says an unknown token is not an error.
//
// op passes the row id from GetRefreshTokenInfo with userID set; a token it could not
// identify arrives raw with userID empty.
func (s *Storage) RevokeToken(ctx context.Context, token, userID, clientID string) *oidc.Error {
	var tok *entity.OAuthRefreshToken
	var err error
	if userID == "" {
		tok, err = s.Repo.RefreshByHash(ctx, hashToken(token))
	} else if id, perr := uuid.Parse(token); perr == nil {
		tok, err = s.Repo.RefreshByID(ctx, id)
	} else {
		return nil // an access token id: JWTs expire on their own
	}
	if err != nil {
		return nil
	}
	g, err := s.Repo.Grant(ctx, tok.GrantID)
	if err != nil || g.ClientID != clientID || (userID != "" && g.AccountID.String() != userID) {
		return nil
	}
	if _, err := s.Repo.RevokeFamily(ctx, tok.FamilyID); err != nil {
		return oidc.ErrServerError()
	}
	return nil
}

func (s *Storage) GetRefreshTokenInfo(ctx context.Context, clientID, token string) (string, string, error) {
	tok, err := s.Repo.RefreshByHash(ctx, hashToken(token))
	if err != nil {
		return "", "", op.ErrInvalidRefreshToken
	}
	g, err := s.Repo.Grant(ctx, tok.GrantID)
	if err != nil || g.ClientID != clientID {
		return "", "", op.ErrInvalidRefreshToken
	}
	return g.AccountID.String(), tok.ID.String(), nil
}

// --- keys

type signingKey struct {
	key *rsa.PrivateKey
	id  string
}

func (k signingKey) SignatureAlgorithm() jose.SignatureAlgorithm { return jose.RS256 }
func (k signingKey) Key() any                                    { return k.key }
func (k signingKey) ID() string                                  { return k.id }

type publicKey struct {
	key *rsa.PublicKey
	id  string
}

func (k publicKey) ID() string                         { return k.id }
func (k publicKey) Algorithm() jose.SignatureAlgorithm { return jose.RS256 }
func (k publicKey) Use() string                        { return "sig" }
func (k publicKey) Key() any                           { return k.key }

func (s *Storage) SigningKey(context.Context) (op.SigningKey, error) {
	return signingKey{key: s.Key, id: s.KeyID}, nil
}
func (s *Storage) SignatureAlgorithms(context.Context) ([]jose.SignatureAlgorithm, error) {
	return []jose.SignatureAlgorithm{jose.RS256}, nil
}
func (s *Storage) KeySet(context.Context) ([]op.Key, error) {
	return []op.Key{publicKey{key: &s.Key.PublicKey, id: s.KeyID}}, nil
}

// --- clients and claims

// ErrUnknownClient answers a client_id that is neither registered nor a valid metadata document.
var ErrUnknownClient = errors.New("unknown client")

func (s *Storage) GetClientByClientID(ctx context.Context, clientID string) (op.Client, error) {
	if IsCIMDClientID(clientID) {
		c, err := s.CIMD.Resolve(ctx, clientID)
		if err != nil {
			return nil, ErrUnknownClient
		}
		return NewClient(c, s.WebBaseURL), nil
	}
	c, err := s.Repo.ClientByClientID(ctx, clientID)
	if err != nil {
		if errors.Is(err, repository.ErrNotFound) {
			return nil, ErrUnknownClient
		}
		return nil, oidc.ErrServerError()
	}
	if c.Kind != entity.OAuthClientDCR {
		return nil, ErrUnknownClient
	}
	return NewClient(c, s.WebBaseURL), nil
}

func (s *Storage) AuthorizeClientIDSecret(context.Context, string, string) error {
	return errors.New("client secrets are not supported")
}

func (s *Storage) SetUserinfoFromScopes(context.Context, *oidc.UserInfo, string, string, []string) error {
	return nil
}
func (s *Storage) SetUserinfoFromToken(context.Context, *oidc.UserInfo, string, string, string) error {
	return errors.New("userinfo is not supported")
}
func (s *Storage) SetIntrospectionFromToken(context.Context, *oidc.IntrospectionResponse, string, string, string) error {
	return errors.New("introspection is not supported")
}
func (s *Storage) GetPrivateClaimsFromScopes(context.Context, string, string, []string) (map[string]any, error) {
	return nil, errors.New("use GetPrivateClaimsFromRequest")
}
func (s *Storage) GetKeyByIDAndClientID(context.Context, string, string) (*jose.JSONWebKey, error) {
	return nil, errors.New("jwt profile is not supported")
}
func (s *Storage) ValidateJWTProfileScopes(context.Context, string, []string) ([]string, error) {
	return nil, errors.New("jwt profile is not supported")
}
func (s *Storage) Health(context.Context) error { return nil }

// GetPrivateClaimsFromRequest builds the claims every Prova service already reads from a
// web token (account_id, username, tv, wallet, roles), plus scope. No permissions, no admin roles.
func (s *Storage) GetPrivateClaimsFromRequest(ctx context.Context, req op.TokenRequest, _ []string) (map[string]any, error) {
	id, err := uuid.Parse(req.GetSubject())
	if err != nil {
		return nil, oidc.ErrInvalidGrant()
	}
	acct, roles, err := s.accountAllowed(ctx, s.Accounts, s.Roles, id)
	if errors.Is(err, errInvalidGrant) {
		return nil, oidc.ErrInvalidGrant()
	}
	if err != nil {
		return nil, fmt.Errorf("Storage.GetPrivateClaimsFromRequest: %w", err)
	}
	codes := make([]string, 0, len(roles))
	for _, r := range roles {
		codes = append(codes, r.Code)
	}
	claims := map[string]any{
		"account_id": acct.ID.String(),
		"username":   acct.Username,
		"tv":         acct.TokenVersion,
		"scope":      strings.Join(provaScopes(req.GetScopes()), " "),
	}
	if rs := FilterRoles(codes); len(rs) > 0 {
		claims["roles"] = rs
	}
	if w := strings.ToLower(acct.PrimaryWallet); w != "" {
		claims["wallet"] = w
	}
	return claims, nil
}
