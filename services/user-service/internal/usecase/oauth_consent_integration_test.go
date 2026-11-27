package usecase

import (
	"context"
	"errors"
	"net/url"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/repository"
)

type fakeStepUp struct {
	calls int
	err   error
}

func (f *fakeStepUp) StepUp(context.Context, uuid.UUID, string, SessionMeta) error {
	f.calls++
	return f.err
}

type consentEnv struct {
	pool    *pgxpool.Pool
	repo    repository.OAuthServerRepository
	uc      *OAuthConsentUsecase
	mfa     *fakeStepUp
	account uuid.UUID
	client  string
	now     time.Time
}

func newConsentEnv(t *testing.T, totp bool) *consentEnv {
	t.Helper()
	raw := os.Getenv("TEST_DATABASE_URL")
	if raw == "" {
		if os.Getenv("CI") != "" {
			t.Fatal("TEST_DATABASE_URL not set")
		}
		t.Skip("TEST_DATABASE_URL not set")
	}
	pool, err := pgxpool.New(context.Background(), raw)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	e := &consentEnv{pool: pool, repo: repository.NewOAuthServerRepository(pool), mfa: &fakeStepUp{}, account: uuid.New(),
		now: time.Now().UTC()}
	short := e.account.String()[:8]
	if _, err := pool.Exec(context.Background(), `INSERT INTO accounts (id, username, email, status, totp_enabled)
		VALUES ($1, $2, $3, 'active', $4)`, e.account, "cs"+short, "cs"+short+"@t.test", totp); err != nil {
		t.Fatal(err)
	}
	e.client = "https://claude.ai/oauth/mcp-oauth-client-metadata"
	if err := e.repo.UpsertClient(context.Background(), &entity.OAuthClient{ClientID: e.client + "?" + short, Kind: "cimd",
		Name: "Claude", RedirectURIs: []string{"https://claude.ai/api/mcp/auth_callback"}}); err != nil {
		t.Fatal(err)
	}
	e.client += "?" + short
	e.uc = &OAuthConsentUsecase{Repo: e.repo, Tx: repository.NewTx(pool), Accounts: repository.NewAccountRepository(pool),
		Roles: repository.NewRBACRepository(pool), MFA: e.mfa, Callback: func(id string) string { return "https://provaspace.app/oauth/authorize/callback?id=" + id },
		Now: func() time.Time { return e.now }}
	return e
}

func (e *consentEnv) request(t *testing.T) string {
	t.Helper()
	id := uuid.New()
	if err := e.repo.InsertAuthRequest(context.Background(), &entity.OAuthAuthRequest{ID: id, ClientID: e.client,
		RedirectURI: "https://claude.ai/api/mcp/auth_callback", Scopes: []string{"search", "credits", "ai.generate"},
		State: "s1", CodeChallenge: "c", CreatedAt: e.now, ExpiresAt: e.now.Add(10 * time.Minute)}); err != nil {
		t.Fatal(err)
	}
	return id.String()
}

func approve(scopes ...string) ConsentDecision {
	return ConsentDecision{Decision: "approve", Scopes: scopes}
}

func TestConsent_View_VerifiedHostAndScopes(t *testing.T) {
	e := newConsentEnv(t, false)
	v, err := e.uc.View(context.Background(), e.account, e.request(t))
	if err != nil {
		t.Fatal(err)
	}
	if v.ClientName != "Claude" || v.VerifiedHost == nil || *v.VerifiedHost != "claude.ai" || v.RedirectHost != "claude.ai" ||
		len(v.Scopes) != 3 || v.MFARequired {
		t.Fatalf("%+v", v)
	}
}

func TestConsent_Approve_SubsetOfRequested_GrantUpserted(t *testing.T) {
	e := newConsentEnv(t, false)
	id := e.request(t)
	redirect, err := e.uc.Decide(context.Background(), e.account, id, approve("search", "credits"), SessionMeta{})
	if err != nil || !strings.HasSuffix(redirect, "?id="+id) {
		t.Fatalf("redirect %q err %v", redirect, err)
	}
	r, _ := e.repo.AuthRequest(context.Background(), uuid.MustParse(id))
	if !r.Done || len(r.ApprovedScopes) != 2 || r.GrantID == nil || *r.AccountID != e.account {
		t.Fatalf("request %+v", r)
	}
	apps, err := e.uc.Apps(context.Background(), e.account)
	if err != nil || len(apps) != 1 || apps[0].ClientName != "Claude" || len(apps[0].Scopes) != 2 {
		t.Fatalf("apps %+v err %v", apps, err)
	}
}

func TestConsent_ApproveNoScopes_Validation(t *testing.T) {
	e := newConsentEnv(t, false)
	if _, err := e.uc.Decide(context.Background(), e.account, e.request(t), approve(), SessionMeta{}); !errors.Is(err, ErrConsentScopes) {
		t.Fatalf("err %v", err)
	}
}

func TestConsent_ScopeNotRequested_Validation(t *testing.T) {
	e := newConsentEnv(t, false)
	if _, err := e.uc.Decide(context.Background(), e.account, e.request(t), approve("search", "drafts.create"), SessionMeta{}); !errors.Is(err, ErrConsentScopes) {
		t.Fatalf("err %v", err)
	}
}

func TestConsent_Expired_NotFound(t *testing.T) {
	e := newConsentEnv(t, false)
	id := e.request(t)
	e.now = e.now.Add(11 * time.Minute)
	if _, err := e.uc.View(context.Background(), e.account, id); !errors.Is(err, ErrConsentNotFound) {
		t.Fatalf("err %v", err)
	}
	if _, err := e.uc.Decide(context.Background(), e.account, id, approve("search"), SessionMeta{}); !errors.Is(err, ErrConsentNotFound) {
		t.Fatalf("err %v", err)
	}
}

func TestConsent_AlreadyDone_Conflict(t *testing.T) {
	e := newConsentEnv(t, false)
	id := e.request(t)
	if _, err := e.uc.Decide(context.Background(), e.account, id, approve("search"), SessionMeta{}); err != nil {
		t.Fatal(err)
	}
	if _, err := e.uc.Decide(context.Background(), e.account, id, approve("search"), SessionMeta{}); !errors.Is(err, ErrConsentDone) {
		t.Fatalf("err %v", err)
	}
}

func TestConsent_MFAEnabledNoCode_StepUpRequired(t *testing.T) {
	e := newConsentEnv(t, true)
	id := e.request(t)
	v, _ := e.uc.View(context.Background(), e.account, id)
	if !v.MFARequired {
		t.Fatal("mfa_required false")
	}
	if _, err := e.uc.Decide(context.Background(), e.account, id, approve("search"), SessionMeta{}); !errors.Is(err, ErrMFAStepUpRequired) {
		t.Fatalf("err %v", err)
	}
	if e.mfa.calls != 0 {
		t.Fatal("step-up called without a code")
	}
}

func TestConsent_MFAWrongCode_MFAErrorAndAttemptCounted(t *testing.T) {
	e := newConsentEnv(t, true)
	e.mfa.err = ErrMFACodeInvalid
	id := e.request(t)
	d := approve("search")
	d.MFACode = "123456"
	if _, err := e.uc.Decide(context.Background(), e.account, id, d, SessionMeta{}); !errors.Is(err, ErrMFACodeInvalid) {
		t.Fatalf("err %v", err)
	}
	if e.mfa.calls != 1 {
		t.Fatalf("step-up calls %d", e.mfa.calls)
	}
	r, _ := e.repo.AuthRequest(context.Background(), uuid.MustParse(id))
	if r.Done {
		t.Fatal("approved with a wrong code")
	}
	e.mfa.err = nil
	if _, err := e.uc.Decide(context.Background(), e.account, id, d, SessionMeta{}); err != nil {
		t.Fatalf("right code: %v", err)
	}
}

func TestConsent_Deny_RedirectAccessDenied(t *testing.T) {
	e := newConsentEnv(t, false)
	id := e.request(t)
	redirect, err := e.uc.Decide(context.Background(), e.account, id, ConsentDecision{Decision: "deny"}, SessionMeta{})
	if err != nil {
		t.Fatal(err)
	}
	u, _ := url.Parse(redirect)
	if u.Host != "claude.ai" || u.Query().Get("error") != "access_denied" || u.Query().Get("state") != "s1" {
		t.Fatalf("redirect %s", redirect)
	}
	if _, err := e.repo.AuthRequest(context.Background(), uuid.MustParse(id)); !errors.Is(err, repository.ErrNotFound) {
		t.Fatalf("request kept after deny: %v", err)
	}
}

func TestConsent_BannedAccount_Forbidden(t *testing.T) {
	e := newConsentEnv(t, false)
	if _, err := e.pool.Exec(context.Background(), `UPDATE accounts SET is_banned = TRUE, status = 'banned' WHERE id = $1`, e.account); err != nil {
		t.Fatal(err)
	}
	if _, err := e.uc.Decide(context.Background(), e.account, e.request(t), approve("search"), SessionMeta{}); !errors.Is(err, ErrConsentAccount) {
		t.Fatalf("err %v", err)
	}
}

// Owner rule: an AI app must never act under an admin or moderator identity, so staff
// accounts cannot even see or approve the consent screen.
func TestConsent_StaffAccount_Forbidden(t *testing.T) {
	for _, code := range []string{"MODERATOR", "ADMIN", "SUPER_ADMIN"} {
		t.Run(code, func(t *testing.T) {
			e := newConsentEnv(t, false)
			rbac := repository.NewRBACRepository(e.pool)
			role, err := rbac.GetRoleByCode(context.Background(), code)
			if err != nil {
				t.Fatal(err)
			}
			if err := rbac.AssignRole(context.Background(), e.account, role.ID, nil); err != nil {
				t.Fatal(err)
			}
			id := e.request(t)
			if _, err := e.uc.View(context.Background(), e.account, id); !errors.Is(err, ErrConsentStaff) {
				t.Fatalf("view err %v", err)
			}
			if _, err := e.uc.Decide(context.Background(), e.account, id, approve("search"), SessionMeta{}); !errors.Is(err, ErrConsentStaff) {
				t.Fatalf("decide err %v", err)
			}
		})
	}
}

func TestConsent_DeletionRequested_Forbidden(t *testing.T) {
	e := newConsentEnv(t, false)
	if _, err := e.pool.Exec(context.Background(), `UPDATE accounts SET deletion_requested_at = NOW() WHERE id = $1`, e.account); err != nil {
		t.Fatal(err)
	}
	if _, err := e.uc.Decide(context.Background(), e.account, e.request(t), approve("search"), SessionMeta{}); !errors.Is(err, ErrConsentAccount) {
		t.Fatalf("err %v", err)
	}
}

func TestConnectedApps_Revoke_GrantAndFamiliesRevoked(t *testing.T) {
	e := newConsentEnv(t, false)
	if _, err := e.uc.Decide(context.Background(), e.account, e.request(t), approve("search"), SessionMeta{}); err != nil {
		t.Fatal(err)
	}
	apps, _ := e.uc.Apps(context.Background(), e.account)
	grant := apps[0].GrantID
	tok := &entity.OAuthRefreshToken{GrantID: grant, TokenHash: []byte(uuid.NewString()), Status: entity.RefreshActive,
		Scopes: []string{"search"}, AuthTime: e.now, FamilyExpiresAt: e.now.Add(time.Hour), CreatedAt: e.now}
	if err := e.repo.InsertRefresh(context.Background(), tok); err != nil {
		t.Fatal(err)
	}
	if err := e.uc.RevokeApp(context.Background(), e.account, grant); err != nil {
		t.Fatal(err)
	}
	got, _ := e.repo.RefreshByHash(context.Background(), tok.TokenHash)
	if got.Status != entity.RefreshRevoked {
		t.Fatalf("refresh status %s", got.Status)
	}
	if apps, _ := e.uc.Apps(context.Background(), e.account); len(apps) != 0 {
		t.Fatalf("apps after revoke %v", apps)
	}
}

func TestConnectedApps_RevokeOthersGrant_NotFound(t *testing.T) {
	e := newConsentEnv(t, false)
	if _, err := e.uc.Decide(context.Background(), e.account, e.request(t), approve("search"), SessionMeta{}); err != nil {
		t.Fatal(err)
	}
	apps, _ := e.uc.Apps(context.Background(), e.account)
	if err := e.uc.RevokeApp(context.Background(), uuid.New(), apps[0].GrantID); !errors.Is(err, ErrConnectedAppNotFound) {
		t.Fatalf("err %v", err)
	}
}

func TestOAuthSweep_ExpiredRequestsAndUnusedDCRClientsRemoved(t *testing.T) {
	e := newConsentEnv(t, false)
	id := e.request(t)
	ctx := context.Background()
	old := "dcr_old_" + e.account.String()[:6]
	if err := e.repo.UpsertClient(ctx, &entity.OAuthClient{ClientID: old, Kind: "dcr", Name: "Old", RedirectURIs: []string{"https://a.com/cb"}}); err != nil {
		t.Fatal(err)
	}
	if _, err := e.pool.Exec(ctx, `UPDATE oauth_clients SET created_at = NOW() - INTERVAL '31 days' WHERE client_id = $1`, old); err != nil {
		t.Fatal(err)
	}
	e.now = e.now.Add(time.Hour)
	if err := e.uc.Sweep(ctx); err != nil {
		t.Fatal(err)
	}
	if _, err := e.repo.AuthRequest(ctx, uuid.MustParse(id)); !errors.Is(err, repository.ErrNotFound) {
		t.Fatalf("expired request kept: %v", err)
	}
	if _, err := e.repo.ClientByClientID(ctx, old); !errors.Is(err, repository.ErrNotFound) {
		t.Fatalf("unused dcr client kept: %v", err)
	}
}
