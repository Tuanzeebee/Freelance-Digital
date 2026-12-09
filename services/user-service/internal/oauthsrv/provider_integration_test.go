package oauthsrv

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"net"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/repository"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/token"
)

type auditSink struct {
	mu   sync.Mutex
	logs []entity.AuditLog
}

func (a *auditSink) Enqueue(l entity.AuditLog) {
	a.mu.Lock()
	a.logs = append(a.logs, l)
	a.mu.Unlock()
}

func (a *auditSink) count(action string) int {
	a.mu.Lock()
	defer a.mu.Unlock()
	n := 0
	for _, l := range a.logs {
		if l.Action == action {
			n++
		}
	}
	return n
}

type oauthEnv struct {
	t        *testing.T
	pool     *pgxpool.Pool
	repo     repository.OAuthServerRepository
	st       *Storage
	prov     *Provider
	srv      *httptest.Server
	tokens   *token.Service
	account  uuid.UUID
	clientID string
	redirect string
	audit    *auditSink
	now      time.Time
	http     *http.Client
}

func testPool(t *testing.T) *pgxpool.Pool {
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
	return pool
}

// newOAuthEnv starts the real op handler on a test server whose URL is the issuer.
func newOAuthEnv(t *testing.T, roles ...string) *oauthEnv {
	t.Helper()
	ctx := context.Background()
	e := &oauthEnv{t: t, pool: testPool(t), audit: &auditSink{}, now: time.Now().UTC()}
	e.repo = repository.NewOAuthServerRepository(e.pool)
	e.account = uuid.New()
	short := e.account.String()[:8]
	if _, err := e.pool.Exec(ctx, `INSERT INTO accounts (id, username, email, status, primary_wallet)
		VALUES ($1, $2, $3, 'active', '0xABCDEF0000000000000000000000000000000001')`,
		e.account, "mcp"+short, "mcp"+short+"@t.test"); err != nil {
		t.Fatal(err)
	}
	for _, r := range roles {
		if _, err := e.pool.Exec(ctx, `INSERT INTO account_roles (account_id, role_id)
			SELECT $1, id FROM roles WHERE code = $2`, e.account, r); err != nil {
			t.Fatal(err)
		}
	}
	e.clientID = "dcr_test_" + short
	e.redirect = "http://127.0.0.1/callback"
	if err := e.repo.UpsertClient(ctx, &entity.OAuthClient{ClientID: e.clientID, Kind: "dcr", Name: "Test App",
		RedirectURIs: []string{e.redirect}}); err != nil {
		t.Fatal(err)
	}
	var err error
	e.tokens, _, err = token.NewService(token.Config{})
	if err != nil {
		t.Fatal(err)
	}
	key, kid := e.tokens.SigningKey()
	e.st = &Storage{Repo: e.repo, Tx: repository.NewTx(e.pool), Accounts: repository.NewAccountRepository(e.pool),
		Roles: repository.NewRBACRepository(e.pool), Audit: e.audit, Key: key, KeyID: kid,
		WebBaseURL: "https://web.test", Now: func() time.Time { return e.now },
		CIMD: &CIMDResolver{Store: e.repo}}
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	issuer := "http://" + ln.Addr().String()
	e.prov, err = NewProvider(ProviderConfig{Issuer: issuer, ResourceURL: "https://provaspace.app/mcp", CryptoKey: [32]byte{1, 2, 3}}, e.st)
	if err != nil {
		t.Fatal(err)
	}
	mux := http.NewServeMux()
	mux.HandleFunc("/.well-known/jwks.json", func(w http.ResponseWriter, _ *http.Request) {
		b, _ := e.tokens.JWKS()
		_, _ = w.Write(b)
	})
	mux.Handle("/", e.prov)
	e.srv = &httptest.Server{Listener: ln, Config: &http.Server{Handler: mux}}
	e.srv.Start()
	t.Cleanup(e.srv.Close)
	e.http = &http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	return e
}

const verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk-long-enough-verifier"

func challenge(v string) string {
	h := sha256.Sum256([]byte(v))
	return base64.RawURLEncoding.EncodeToString(h[:])
}

func (e *oauthEnv) authorize(q url.Values) *http.Response {
	e.t.Helper()
	resp, err := e.http.Get(e.srv.URL + PathAuthorize + "?" + q.Encode())
	if err != nil {
		e.t.Fatal(err)
	}
	return resp
}

func (e *oauthEnv) authQuery() url.Values {
	return url.Values{"client_id": {e.clientID}, "redirect_uri": {e.redirect}, "response_type": {"code"},
		"scope": {"search credits ai.generate"}, "state": {"st8"}, "code_challenge": {challenge(verifier)},
		"code_challenge_method": {"S256"}}
}

// approve does what the consent API does: bind the account, store the scopes and the grant.
func (e *oauthEnv) approve(id string, scopes []string) {
	e.t.Helper()
	ctx := context.Background()
	err := repository.NewTx(e.pool).WithinTx(ctx, func(r repository.Repos) error {
		g, err := r.OAuthServer.UpsertGrant(ctx, e.account, e.clientID, scopes, e.now)
		if err != nil {
			return err
		}
		return r.OAuthServer.ApproveAuthRequest(ctx, uuid.MustParse(id), e.account, g, scopes, e.now)
	})
	if err != nil {
		e.t.Fatal(err)
	}
}

// code runs authorize → approve → callback and returns the code.
func (e *oauthEnv) code(scopes []string) string {
	e.t.Helper()
	resp := e.authorize(e.authQuery())
	loc, _ := url.Parse(resp.Header.Get("Location"))
	if resp.StatusCode != http.StatusFound || loc.Host != "web.test" || loc.Path != "/connect/authorize" {
		e.t.Fatalf("authorize: %d %s", resp.StatusCode, resp.Header.Get("Location"))
	}
	id := loc.Query().Get("id")
	e.approve(id, scopes)
	resp, err := e.http.Get(e.prov.CallbackURL(id))
	if err != nil {
		e.t.Fatal(err)
	}
	cb, _ := url.Parse(resp.Header.Get("Location"))
	if !strings.HasPrefix(resp.Header.Get("Location"), e.redirect) || cb.Query().Get("state") != "st8" || cb.Query().Get("code") == "" {
		e.t.Fatalf("callback: %d %s", resp.StatusCode, resp.Header.Get("Location"))
	}
	return cb.Query().Get("code")
}

type tokenResp struct {
	status  int
	Access  string `json:"access_token"`
	Refresh string `json:"refresh_token"`
	Expires int    `json:"expires_in"`
	Error   string `json:"error"`
}

func (e *oauthEnv) token(form url.Values) tokenResp {
	e.t.Helper()
	resp, err := e.http.PostForm(e.srv.URL+PathToken, form)
	if err != nil {
		e.t.Fatal(err)
	}
	defer resp.Body.Close()
	var tr tokenResp
	_ = json.NewDecoder(resp.Body).Decode(&tr)
	tr.status = resp.StatusCode
	return tr
}

func (e *oauthEnv) exchange(code string) tokenResp {
	return e.token(url.Values{"grant_type": {"authorization_code"}, "code": {code}, "redirect_uri": {e.redirect},
		"client_id": {e.clientID}, "code_verifier": {verifier}})
}

func (e *oauthEnv) refresh(rt string) tokenResp {
	return e.token(url.Values{"grant_type": {"refresh_token"}, "refresh_token": {rt}, "client_id": {e.clientID}})
}

func TestAuthorize_PKCEPlain_InvalidRequest(t *testing.T) {
	e := newOAuthEnv(t)
	q := e.authQuery()
	q.Set("code_challenge", verifier)
	q.Set("code_challenge_method", "plain")
	resp := e.authorize(q)
	if loc := resp.Header.Get("Location"); !strings.Contains(loc, "error=invalid_request") {
		t.Fatalf("%d %s", resp.StatusCode, loc)
	}
}

func TestAuthorize_NoChallenge_InvalidRequest(t *testing.T) {
	e := newOAuthEnv(t)
	q := e.authQuery()
	q.Del("code_challenge")
	q.Del("code_challenge_method")
	resp := e.authorize(q)
	if loc := resp.Header.Get("Location"); !strings.Contains(loc, "error=invalid_request") {
		t.Fatalf("%d %s", resp.StatusCode, loc)
	}
}

func TestAuthorize_OnlyNonProvaScopes_InvalidScope(t *testing.T) {
	e := newOAuthEnv(t)
	q := e.authQuery()
	q.Set("scope", "openid admin")
	resp := e.authorize(q)
	if loc := resp.Header.Get("Location"); !strings.Contains(loc, "error=invalid_scope") {
		t.Fatalf("%d %s", resp.StatusCode, loc)
	}
}

func TestAuthorize_ResourceMismatch_InvalidTarget(t *testing.T) {
	e := newOAuthEnv(t)
	q := e.authQuery()
	q.Set("resource", "https://evil.example/mcp")
	resp := e.authorize(q)
	var body map[string]string
	_ = json.NewDecoder(resp.Body).Decode(&body)
	if resp.StatusCode != 400 || body["error"] != "invalid_target" {
		t.Fatalf("%d %v", resp.StatusCode, body)
	}
	q.Set("resource", "https://provaspace.app/mcp")
	if resp := e.authorize(q); resp.StatusCode != http.StatusFound {
		t.Fatalf("right resource refused: %d", resp.StatusCode)
	}
}

func TestToken_CodeUsedTwice_InvalidGrant(t *testing.T) {
	e := newOAuthEnv(t)
	code := e.code([]string{"search"})
	if tr := e.exchange(code); tr.status != 200 || tr.Access == "" || tr.Refresh == "" {
		t.Fatalf("first exchange %+v", tr)
	}
	if tr := e.exchange(code); tr.status != 400 || tr.Error != "invalid_grant" {
		t.Fatalf("second exchange %+v", tr)
	}
}

func TestToken_WrongVerifier_InvalidGrant(t *testing.T) {
	e := newOAuthEnv(t)
	code := e.code([]string{"search"})
	tr := e.token(url.Values{"grant_type": {"authorization_code"}, "code": {code}, "redirect_uri": {e.redirect},
		"client_id": {e.clientID}, "code_verifier": {verifier + "x"}})
	if tr.status != 400 || tr.Access != "" {
		t.Fatalf("%+v", tr)
	}
}

// Staff accounts get no MCP token at all (not a role-stripped one): the owner rule is that an
// AI app never acts under an admin or moderator identity.
func TestToken_StaffAccount_InvalidGrant(t *testing.T) {
	for _, role := range StaffRoles {
		t.Run(role, func(t *testing.T) {
			e := newOAuthEnv(t, role, "CLIENT")
			if tr := e.exchange(e.code([]string{"search"})); tr.status != 400 || tr.Access != "" {
				t.Fatalf("%+v", tr)
			}
		})
	}
}

// A user promoted to staff after connecting an app loses it at the next refresh.
func TestRefresh_PromotedToStaff_InvalidGrant(t *testing.T) {
	e := newOAuthEnv(t, "CLIENT")
	first := e.exchange(e.code([]string{"search"}))
	if first.status != 200 {
		t.Fatalf("%+v", first)
	}
	if _, err := e.pool.Exec(context.Background(), `INSERT INTO account_roles (account_id, role_id)
		SELECT $1, id FROM roles WHERE code = 'ADMIN'`, e.account); err != nil {
		t.Fatal(err)
	}
	if tr := e.refresh(first.Refresh); tr.status != 400 {
		t.Fatalf("%+v", tr)
	}
}

func TestRefresh_DeletionRequested_InvalidGrant(t *testing.T) {
	e := newOAuthEnv(t)
	first := e.exchange(e.code([]string{"search"}))
	if _, err := e.pool.Exec(context.Background(), `UPDATE accounts SET deletion_requested_at = NOW() WHERE id = $1`, e.account); err != nil {
		t.Fatal(err)
	}
	if tr := e.refresh(first.Refresh); tr.status != 400 {
		t.Fatalf("%+v", tr)
	}
}

func TestToken_AccessTokenClaims_AudProvaMCPScopeNoAdmin(t *testing.T) {
	e := newOAuthEnv(t, "CLIENT")
	tr := e.exchange(e.code([]string{"search", "credits"}))
	if tr.status != 200 || tr.Expires < 890 || tr.Expires > 900 {
		t.Fatalf("%+v", tr)
	}
	v := goauth.NewVerifier(goauth.Config{JWKSURL: e.srv.URL + "/.well-known/jwks.json", Issuer: e.srv.URL, Audience: MCPAudience})
	c, err := v.Verify(context.Background(), tr.Access)
	if err != nil {
		t.Fatal(err)
	}
	if c.AccountID != e.account || c.Scope != "search credits" || c.ClientID != e.clientID || len(c.Permissions) != 0 {
		t.Fatalf("claims %+v", c)
	}
	if len(c.Roles) != 1 || c.Roles[0] != "CLIENT" || c.Wallet != "0xabcdef0000000000000000000000000000000001" {
		t.Fatalf("roles %v wallet %s", c.Roles, c.Wallet)
	}
	if c.ExpiresAt.Sub(c.IssuedAt.Time) > 15*time.Minute {
		t.Fatalf("lifetime %v", c.ExpiresAt.Sub(c.IssuedAt.Time))
	}
	web := goauth.NewVerifier(goauth.Config{JWKSURL: e.srv.URL + "/.well-known/jwks.json", Issuer: e.srv.URL})
	if _, err := web.Verify(context.Background(), tr.Access); err == nil {
		t.Fatal("MCP token accepted with the web audience")
	}
}

func familyStatuses(t *testing.T, e *oauthEnv) map[string]int {
	rows, err := e.pool.Query(context.Background(), `SELECT r.status, count(*) FROM oauth_refresh_tokens r
		JOIN oauth_grants g ON g.id = r.grant_id WHERE g.account_id = $1 GROUP BY r.status`, e.account)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	out := map[string]int{}
	for rows.Next() {
		var s string
		var n int
		_ = rows.Scan(&s, &n)
		out[s] = n
	}
	return out
}

func TestRefresh_Rotation_ParentRotatedChildActive(t *testing.T) {
	e := newOAuthEnv(t)
	first := e.exchange(e.code([]string{"search"}))
	second := e.refresh(first.Refresh)
	if second.status != 200 || second.Refresh == "" || second.Refresh == first.Refresh {
		t.Fatalf("%+v", second)
	}
	if st := familyStatuses(t, e); st["rotated"] != 1 || st["active"] != 1 {
		t.Fatalf("statuses %v", st)
	}
}

func TestRefresh_ReuseRotatedToken_FamilyRevokedAndAudited(t *testing.T) {
	e := newOAuthEnv(t)
	first := e.exchange(e.code([]string{"search"}))
	second := e.refresh(first.Refresh)
	if tr := e.refresh(first.Refresh); tr.status != 400 || tr.Error != "invalid_grant" {
		t.Fatalf("reuse %+v", tr)
	}
	if tr := e.refresh(second.Refresh); tr.status != 400 {
		t.Fatalf("child still works after reuse: %+v", tr)
	}
	if st := familyStatuses(t, e); st["revoked"] != 2 || st["active"] != 0 {
		t.Fatalf("statuses %v", st)
	}
	if e.audit.count("oauth.refresh_reuse") != 1 {
		t.Fatalf("audit %v", e.audit.logs)
	}
}

func TestRefresh_RetryAfterLostResponse_FamilyRevokedAndClientGetsInvalidGrant(t *testing.T) {
	e := newOAuthEnv(t)
	first := e.exchange(e.code([]string{"search"}))
	_ = e.refresh(first.Refresh) // the response is "lost"; the client retries with the same token
	if tr := e.refresh(first.Refresh); tr.status != 400 || tr.Error != "invalid_grant" {
		t.Fatalf("retry %+v", tr)
	}
	if st := familyStatuses(t, e); st["active"] != 0 {
		t.Fatalf("statuses %v", st)
	}
}

func TestRefresh_TenConcurrent_OneSuccessFamilyRevoked(t *testing.T) {
	e := newOAuthEnv(t)
	first := e.exchange(e.code([]string{"search"}))
	var wg sync.WaitGroup
	results := make(chan tokenResp, 10)
	for range 10 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			results <- e.refresh(first.Refresh)
		}()
	}
	wg.Wait()
	close(results)
	ok := 0
	for r := range results {
		if r.status == 200 {
			ok++
		}
	}
	if ok != 1 {
		t.Fatalf("%d successes, want 1", ok)
	}
	if st := familyStatuses(t, e); st["active"] != 0 || st["revoked"] < 2 {
		t.Fatalf("statuses %v", st)
	}
}

// With one DB connection, code that asks the pool for another one while its transaction
// holds this one can never get it; a real pool deadlocks once every connection does it.
func TestTokens_OneDBConnection_NoDeadlock(t *testing.T) {
	e := newOAuthEnv(t)
	code := e.code([]string{"search"})
	cfg := e.pool.Config()
	cfg.MaxConns = 1
	one, err := pgxpool.NewWithConfig(context.Background(), cfg)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(one.Close)
	e.st.Repo, e.st.Tx = repository.NewOAuthServerRepository(one), repository.NewTx(one)
	e.st.Accounts, e.st.Roles = repository.NewAccountRepository(one), repository.NewRBACRepository(one)
	// Closes the hung request's connection, so its context ends and the test fails here.
	e.http.Timeout = 10 * time.Second
	first := e.exchange(code)
	if first.status != 200 {
		t.Fatalf("exchange: %+v", first)
	}
	if tr := e.refresh(first.Refresh); tr.status != 200 {
		t.Fatalf("refresh: %+v", tr)
	}
}

func TestRefresh_PastFamilyExpiry_InvalidGrant(t *testing.T) {
	e := newOAuthEnv(t)
	first := e.exchange(e.code([]string{"search"}))
	e.now = e.now.Add(RefreshFamilyTTL + time.Minute)
	if tr := e.refresh(first.Refresh); tr.status != 400 {
		t.Fatalf("%+v", tr)
	}
}

func TestRefresh_RotationKeepsFamilyExpiry(t *testing.T) {
	e := newOAuthEnv(t)
	first := e.exchange(e.code([]string{"search"}))
	e.now = e.now.Add(6 * 24 * time.Hour)
	second := e.refresh(first.Refresh)
	if second.status != 200 {
		t.Fatalf("%+v", second)
	}
	e.now = e.now.Add(25 * time.Hour) // 7 days + 1 h after the family began
	if tr := e.refresh(second.Refresh); tr.status != 400 {
		t.Fatalf("family extended by rotation: %+v", tr)
	}
}

func TestRefresh_BannedAccount_InvalidGrant(t *testing.T) {
	e := newOAuthEnv(t)
	first := e.exchange(e.code([]string{"search"}))
	if _, err := e.pool.Exec(context.Background(), `UPDATE accounts SET is_banned = TRUE, status = 'banned' WHERE id = $1`, e.account); err != nil {
		t.Fatal(err)
	}
	if tr := e.refresh(first.Refresh); tr.status != 400 {
		t.Fatalf("%+v", tr)
	}
}

func TestRefresh_ScopeCannotGrow(t *testing.T) {
	e := newOAuthEnv(t)
	first := e.exchange(e.code([]string{"search"}))
	tr := e.token(url.Values{"grant_type": {"refresh_token"}, "refresh_token": {first.Refresh}, "client_id": {e.clientID},
		"scope": {"search drafts.create"}})
	if tr.status != 400 {
		t.Fatalf("scope grew: %+v", tr)
	}
}

func TestRevoke_RefreshToken_FamilyRevoked(t *testing.T) {
	e := newOAuthEnv(t)
	first := e.exchange(e.code([]string{"search"}))
	resp, err := e.http.PostForm(e.srv.URL+PathRevoke, url.Values{"token": {first.Refresh}, "token_type_hint": {"refresh_token"},
		"client_id": {e.clientID}})
	if err != nil || resp.StatusCode != 200 {
		t.Fatalf("revoke %v %v", resp, err)
	}
	if tr := e.refresh(first.Refresh); tr.status != 400 {
		t.Fatalf("%+v", tr)
	}
}

func TestDiscovery_RFC8414_S256OnlyNoneAuthCIMDSupported(t *testing.T) {
	e := newOAuthEnv(t)
	for _, p := range []string{"/.well-known/oauth-authorization-server", "/.well-known/openid-configuration"} {
		resp, err := http.Get(e.srv.URL + p)
		if err != nil {
			t.Fatal(err)
		}
		var d map[string]any
		_ = json.NewDecoder(resp.Body).Decode(&d)
		if d["issuer"] != e.srv.URL || d["registration_endpoint"] != e.srv.URL+"/oauth/register" ||
			d["client_id_metadata_document_supported"] != true {
			t.Fatalf("%s: %v", p, d)
		}
		if m := d["code_challenge_methods_supported"].([]any); len(m) != 1 || m[0] != "S256" {
			t.Fatalf("methods %v", m)
		}
		if m := d["token_endpoint_auth_methods_supported"].([]any); len(m) != 1 || m[0] != "none" {
			t.Fatalf("auth methods %v", m)
		}
	}
}

func TestUnknownClient_Authorize_Refused(t *testing.T) {
	e := newOAuthEnv(t)
	q := e.authQuery()
	q.Set("client_id", "dcr_nope")
	if resp := e.authorize(q); resp.StatusCode == http.StatusFound && strings.Contains(resp.Header.Get("Location"), "/connect/") {
		t.Fatal("unknown client reached consent")
	}
}

func TestAuthorize_RedirectNotRegistered_Refused(t *testing.T) {
	e := newOAuthEnv(t)
	q := e.authQuery()
	q.Set("redirect_uri", "https://evil.example/cb")
	if resp := e.authorize(q); resp.StatusCode == http.StatusFound {
		t.Fatalf("redirected to %s", resp.Header.Get("Location"))
	}
	q.Set("redirect_uri", "http://127.0.0.1:53999/callback") // loopback, other port: allowed
	if resp := e.authorize(q); resp.StatusCode != http.StatusFound || !strings.Contains(resp.Header.Get("Location"), "/connect/") {
		t.Fatalf("loopback port refused: %d %s", resp.StatusCode, resp.Header.Get("Location"))
	}
}
