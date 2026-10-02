package usecase

// Google OAuth tests — D3 linking rules with a fake provider.

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/oauth"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/repository"
)

// ---- fakes ----

type fakeOAuthRepo struct {
	identities map[string]*entity.OAuthIdentity // key: provider+"|"+uid
}

func newFakeOAuthRepo() *fakeOAuthRepo {
	return &fakeOAuthRepo{identities: map[string]*entity.OAuthIdentity{}}
}

func (f *fakeOAuthRepo) GetByProviderUID(_ context.Context, provider, uid string) (*entity.OAuthIdentity, error) {
	if o, ok := f.identities[provider+"|"+uid]; ok {
		return o, nil
	}
	return nil, repository.ErrNotFound
}

func (f *fakeOAuthRepo) Insert(_ context.Context, o *entity.OAuthIdentity) error {
	key := o.Provider + "|" + o.ProviderUID
	if _, exists := f.identities[key]; exists {
		return repository.ErrDuplicate
	}
	if o.ID == uuid.Nil {
		o.ID = uuid.New()
	}
	if o.LinkedAt.IsZero() {
		o.LinkedAt = time.Now().UTC()
	}
	cp := *o
	f.identities[key] = &cp
	return nil
}

// fakeOAuthProvider maps codes to identities.
type fakeOAuthProvider struct {
	identities map[string]*oauth.Identity // code → identity
	configured bool
}

func newFakeOAuthProvider() *fakeOAuthProvider {
	return &fakeOAuthProvider{identities: map[string]*oauth.Identity{}, configured: true}
}

func (f *fakeOAuthProvider) AuthURL(state, challenge string) string {
	return "https://accounts.google.com/o/oauth2/v2/auth?state=" + state + "&code_challenge=" + challenge
}

func (f *fakeOAuthProvider) Exchange(_ context.Context, code, _ string) (*oauth.Identity, error) {
	if id, ok := f.identities[code]; ok {
		return id, nil
	}
	return nil, errors.New("invalid code")
}

func (f *fakeOAuthProvider) Configured() bool { return f.configured }

// withOAuth attaches a fake provider + repo to the fixture.
func (fx *authFixture) withOAuth() *fakeOAuthProvider {
	provider := newFakeOAuthProvider()
	repo := newFakeOAuthRepo()
	fx.uc.oauthProviders = map[string]oauth.Provider{"google": provider}
	fx.uc.oauthRepo = repo
	// rebind tx bundle so transactional inserts hit the same fake
	fx.uc.tx = fakeTx{repos: repository.Repos{
		Accounts: fx.accounts, RBAC: fx.rbac, Refresh: fx.refresh,
		Outbox: fx.outbox, Wallets: fx.wallets, TOTP: fx.totp, OAuth: repo,
		Profiles: fx.profiles,
	}}
	return provider
}

// ---- tests ----

func TestOAuthCallback_NewVerifiedEmail_CreatesActiveAccount(t *testing.T) {
	fx := newAuthFixture(t)
	provider := fx.withOAuth()
	provider.identities["code-1"] = &oauth.Identity{
		Provider: "google", Sub: "sub-1", Email: "alice@gmail.com", EmailVerified: true, Name: "Alice",
	}

	out, err := fx.uc.OAuthCallback(context.Background(), "google", "code-1", "verifier", SessionMeta{IP: "1.2.3.4"})
	if err != nil {
		t.Fatalf("callback: %v", err)
	}
	if out.AccessToken == "" || out.RefreshToken == "" {
		t.Fatal("expected token pair")
	}
	acct, err := fx.accounts.GetByEmail(context.Background(), "alice@gmail.com")
	if err != nil {
		t.Fatalf("account not created: %v", err)
	}
	if acct.Status != entity.StatusActive || acct.EmailVerifiedAt == nil {
		t.Fatalf("Google-verified email must yield an active account: %+v", acct)
	}
	if roles := fx.rbac.accountRoles[acct.ID]; len(roles) != 1 || roles[0] != "CLIENT" {
		t.Fatalf("want CLIENT role; got %v", roles)
	}
	claims, _ := fx.tokens.ParseAccessToken(out.AccessToken)
	if len(claims.AMR) != 1 || claims.AMR[0] != "oauth" {
		t.Fatalf("want amr=[oauth]; got %v", claims.AMR)
	}
	if !fx.outbox.has("auth.account.registered") {
		t.Fatal("missing auth.account.registered event")
	}
}

func TestOAuthCallback_KnownSub_LogsIntoSameAccount(t *testing.T) {
	fx := newAuthFixture(t)
	provider := fx.withOAuth()
	provider.identities["code-1"] = &oauth.Identity{
		Provider: "google", Sub: "sub-1", Email: "alice@gmail.com", EmailVerified: true,
	}

	first, err := fx.uc.OAuthCallback(context.Background(), "google", "code-1", "v", SessionMeta{})
	if err != nil {
		t.Fatalf("first: %v", err)
	}
	second, err := fx.uc.OAuthCallback(context.Background(), "google", "code-1", "v", SessionMeta{})
	if err != nil {
		t.Fatalf("second: %v", err)
	}
	if first.Account.ID != second.Account.ID {
		t.Fatal("same sub must map to same account")
	}
	if len(fx.accounts.accounts) != 1 {
		t.Fatalf("no duplicate accounts; got %d", len(fx.accounts.accounts))
	}
}

func TestOAuthCallback_VerifiedEmailMatchesExistingAccount_AutoLinks(t *testing.T) {
	fx := newAuthFixture(t)
	provider := fx.withOAuth()
	existing := fx.registerAndVerify(t, "alice@example.com") // password account
	provider.identities["code-1"] = &oauth.Identity{
		Provider: "google", Sub: "sub-9", Email: "alice@example.com", EmailVerified: true,
	}

	out, err := fx.uc.OAuthCallback(context.Background(), "google", "code-1", "v", SessionMeta{})
	if err != nil {
		t.Fatalf("callback: %v", err)
	}
	if out.Account.ID != existing.ID {
		t.Fatal("D3: verified email must auto-link to the existing account")
	}
	if len(fx.accounts.accounts) != 1 {
		t.Fatal("no second account may be created")
	}
	// Identity persisted → next login hits the sub fast-path.
	if _, err := fx.uc.oauthRepo.GetByProviderUID(context.Background(), "google", "sub-9"); err != nil {
		t.Fatalf("identity not linked: %v", err)
	}
}

func TestOAuthCallback_UnverifiedEmail_Refused(t *testing.T) {
	fx := newAuthFixture(t)
	provider := fx.withOAuth()
	fx.registerAndVerify(t, "alice@example.com")
	provider.identities["code-1"] = &oauth.Identity{
		Provider: "google", Sub: "sub-9", Email: "alice@example.com", EmailVerified: false,
	}

	_, err := fx.uc.OAuthCallback(context.Background(), "google", "code-1", "v", SessionMeta{})
	if !errors.Is(err, ErrOAuthEmailUnverified) {
		t.Fatalf("D3: unverified email must be refused; got %v", err)
	}
	if _, err := fx.uc.oauthRepo.GetByProviderUID(context.Background(), "google", "sub-9"); !errors.Is(err, repository.ErrNotFound) {
		t.Fatal("no identity may be linked for an unverified email")
	}
	if len(fx.accounts.accounts) != 1 {
		t.Fatal("no account may be created for an unverified email")
	}
}

func TestOAuthCallback_MissingEmail_Refused(t *testing.T) {
	fx := newAuthFixture(t)
	provider := fx.withOAuth()
	provider.identities["code-1"] = &oauth.Identity{Provider: "google", Sub: "sub-1", EmailVerified: true}

	if _, err := fx.uc.OAuthCallback(context.Background(), "google", "code-1", "v", SessionMeta{}); !errors.Is(err, ErrOAuthEmailUnverified) {
		t.Fatalf("missing email must be refused; got %v", err)
	}
}

func TestOAuthCallback_BannedAccount_Rejected(t *testing.T) {
	fx := newAuthFixture(t)
	provider := fx.withOAuth()
	acct := fx.registerAndVerify(t, "alice@example.com")
	fx.accounts.accounts[acct.ID].Status = entity.StatusBanned
	provider.identities["code-1"] = &oauth.Identity{
		Provider: "google", Sub: "sub-9", Email: "alice@example.com", EmailVerified: true,
	}

	if _, err := fx.uc.OAuthCallback(context.Background(), "google", "code-1", "v", SessionMeta{}); !errors.Is(err, ErrAccountBanned) {
		t.Fatalf("guardAccountLoginable must run on oauth (§6.3); got %v", err)
	}
}

func TestOAuthCallback_BadCode_ExchangeFails(t *testing.T) {
	fx := newAuthFixture(t)
	fx.withOAuth()
	if _, err := fx.uc.OAuthCallback(context.Background(), "google", "nope", "v", SessionMeta{}); !errors.Is(err, ErrOAuthExchangeFailed) {
		t.Fatalf("want ErrOAuthExchangeFailed; got %v", err)
	}
}

func TestOAuthStart_UnconfiguredProvider_Unavailable(t *testing.T) {
	fx := newAuthFixture(t)
	if _, _, _, err := fx.uc.OAuthStart(context.Background(), "google"); !errors.Is(err, ErrOAuthNotConfigured) {
		t.Fatalf("nil provider: want ErrOAuthNotConfigured; got %v", err)
	}
	provider := fx.withOAuth()
	if _, _, _, err := fx.uc.OAuthStart(context.Background(), "myspace"); !errors.Is(err, ErrOAuthNotConfigured) {
		t.Fatalf("unknown provider: want ErrOAuthNotConfigured; got %v", err)
	}
	provider.configured = false
	if _, _, _, err := fx.uc.OAuthStart(context.Background(), "google"); !errors.Is(err, ErrOAuthNotConfigured) {
		t.Fatalf("unconfigured: want ErrOAuthNotConfigured; got %v", err)
	}
	if _, err := fx.uc.OAuthCallback(context.Background(), "google", "c", "v", SessionMeta{}); !errors.Is(err, ErrOAuthNotConfigured) {
		t.Fatalf("callback unconfigured: want ErrOAuthNotConfigured; got %v", err)
	}
}

func TestOAuthStart_ReturnsURLWithStateAndChallenge(t *testing.T) {
	fx := newAuthFixture(t)
	fx.withOAuth()
	authURL, state, verifier, err := fx.uc.OAuthStart(context.Background(), "google")
	if err != nil {
		t.Fatalf("start: %v", err)
	}
	if state == "" || verifier == "" || len(verifier) < 43 {
		t.Fatalf("bad PKCE params: state=%q verifier=%q", state, verifier)
	}
	if !strings.Contains(authURL, "state="+state) {
		t.Fatalf("auth url must carry state: %s", authURL)
	}
}
