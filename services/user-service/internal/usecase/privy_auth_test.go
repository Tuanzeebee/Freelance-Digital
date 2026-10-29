package usecase

// Privy login tests (ADR-010 §3.2–3.6): token exchange, first-login account
// creation, embedded wallet, linked-method sync.

import (
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/x509"
	"encoding/json"
	"encoding/pem"
	"errors"
	"fmt"
	"maps"
	"slices"
	"strings"
	"testing"
	"time"
	"unicode/utf8"

	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/privy"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/repository"
)

// ---- fakes ----

type fakePrivyRepo struct {
	byDID map[string]*entity.PrivyIdentity
	// missNext makes GetByDID answer NotFound this many times, simulating a
	// second tab that finished the first login between our read and insert.
	missNext int
}

func newFakePrivyRepo() *fakePrivyRepo {
	return &fakePrivyRepo{byDID: map[string]*entity.PrivyIdentity{}}
}

func (f *fakePrivyRepo) GetByDID(_ context.Context, did string) (*entity.PrivyIdentity, error) {
	if f.missNext > 0 {
		f.missNext--
		return nil, repository.ErrNotFound
	}
	p, ok := f.byDID[did]
	if !ok {
		return nil, repository.ErrNotFound
	}
	cp := *p
	return &cp, nil
}

func (f *fakePrivyRepo) GetByAccount(_ context.Context, accountID uuid.UUID) (*entity.PrivyIdentity, error) {
	for _, p := range f.byDID {
		if p.AccountID == accountID {
			cp := *p
			return &cp, nil
		}
	}
	return nil, repository.ErrNotFound
}

func (f *fakePrivyRepo) Insert(_ context.Context, p *entity.PrivyIdentity) error {
	if _, err := f.GetByAccount(context.Background(), p.AccountID); err == nil {
		return repository.ErrDuplicate
	}
	if _, ok := f.byDID[p.DID]; ok {
		return repository.ErrDuplicate
	}
	cp := *p
	f.byDID[p.DID] = &cp
	return nil
}

func (f *fakePrivyRepo) UpdateSnapshot(_ context.Context, accountID uuid.UUID, contactEmail string, methods []entity.LinkedMethod, at time.Time) error {
	for _, p := range f.byDID {
		if p.AccountID == accountID {
			p.ContactEmail, p.LinkedMethods, p.SyncedAt = contactEmail, methods, at
			return nil
		}
	}
	return fmt.Errorf("fakePrivyRepo.UpdateSnapshot: %w", repository.ErrNotFound)
}

// snapshotTx is fakeTx with a crude rollback: when fn fails, the account,
// profile, role, wallet and outbox fakes go back to their state before fn
// (shallow copies — enough to undo inserts, which is all these flows do).
type snapshotTx struct {
	fx    *authFixture
	repos repository.Repos
}

func (s snapshotTx) WithinTx(_ context.Context, fn func(r repository.Repos) error) error {
	fx := s.fx
	accts, profiles := maps.Clone(fx.accounts.accounts), maps.Clone(fx.profiles.byID)
	roles := maps.Clone(fx.rbac.accountRoles)
	wallets, order := maps.Clone(fx.wallets.wallets), slices.Clone(fx.wallets.order)
	events := slices.Clone(fx.outbox.events)
	if err := fn(s.repos); err != nil {
		fx.accounts.accounts, fx.profiles.byID, fx.rbac.accountRoles = accts, profiles, roles
		fx.wallets.wallets, fx.wallets.order, fx.outbox.events = wallets, order, events
		return err
	}
	return nil
}

type failingSender struct{}

func (failingSender) Send(context.Context, string, string, string) error {
	return errors.New("smtp down")
}

// privyMint signs a Privy-style ES256 token for did. linked == nil mints an
// access token (sid, no linked_accounts); non-nil, even empty, mints an
// identity token whose linked_accounts claim is linked.
type privyMint func(did string, linked []map[string]any) string

const privyTestApp = "app-test"

// withPrivy wires a real Verifier (fresh P-256 key) and a fake repo into the
// fixture, with a rollback-capable tx, and returns the matching token minter.
func (fx *authFixture) withPrivy(t *testing.T) privyMint {
	t.Helper()
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	der, err := x509.MarshalPKIXPublicKey(&key.PublicKey)
	if err != nil {
		t.Fatal(err)
	}
	v, err := privy.NewVerifier(privyTestApp, string(pem.EncodeToMemory(&pem.Block{Type: "PUBLIC KEY", Bytes: der})))
	if err != nil {
		t.Fatal(err)
	}
	fx.privy = newFakePrivyRepo()
	fx.uc.privy = v
	fx.uc.privyRepo = fx.privy
	fx.uc.tx = snapshotTx{fx: fx, repos: repository.Repos{
		Accounts: fx.accounts, RBAC: fx.rbac, Refresh: fx.refresh, Outbox: fx.outbox,
		Wallets: fx.wallets, TOTP: fx.totp, Profiles: fx.profiles, Privy: fx.privy,
	}}
	return func(did string, linked []map[string]any) string {
		t.Helper()
		c := jwt.MapClaims{"sub": did, "iss": "privy.io", "aud": privyTestApp, "exp": time.Now().Add(time.Hour).Unix()}
		if linked == nil {
			c["sid"] = "sess-" + did
		} else {
			b, err := json.Marshal(linked)
			if err != nil {
				t.Fatal(err)
			}
			c["linked_accounts"] = string(b)
		}
		s, err := jwt.NewWithClaims(jwt.SigningMethodES256, c).SignedString(key)
		if err != nil {
			t.Fatal(err)
		}
		return s
	}
}

var privyMeta = SessionMeta{IP: "1.2.3.4", UserAgent: "test-agent"}

// noLinked mints an identity token with no linked accounts.
var noLinked = []map[string]any{}

func privyEx(fx *authFixture, mint privyMint, did string, linked ...map[string]any) (*AuthOutput, error) {
	return fx.uc.PrivyExchange(context.Background(), mint(did, nil), mint(did, append([]map[string]any{}, linked...)), privyMeta)
}

func mustPrivyEx(t *testing.T, fx *authFixture, mint privyMint, did string, linked ...map[string]any) *AuthOutput {
	t.Helper()
	out, err := privyEx(fx, mint, did, linked...)
	if err != nil {
		t.Fatalf("exchange %s: %v", did, err)
	}
	return out
}

func laEmail(addr string) map[string]any { return map[string]any{"type": "email", "address": addr} }
func laGoogle(email, name string) map[string]any {
	return map[string]any{"type": "google_oauth", "email": email, "name": name}
}
func laGitHub(username string) map[string]any {
	return map[string]any{"type": "github_oauth", "username": username, "email": nil}
}
func laEmbedded(addr string) map[string]any {
	return map[string]any{"type": "wallet", "address": addr, "chain_type": "ethereum", "wallet_client_type": "privy"}
}

// Mixed case on purpose: the verifier lowercases.
const (
	embeddedA = "0xAbCdEf0000000000000000000000000000000001"
	embeddedB = "0xAbCdEf0000000000000000000000000000000002"
)

func (fx *authFixture) countEvents(key string) int {
	n := 0
	for _, e := range fx.outbox.events {
		if e.RoutingKey == key {
			n++
		}
	}
	return n
}

func (fx *authFixture) countAudit(action string) int {
	n := 0
	for _, a := range fx.audit.actions {
		if a == action {
			n++
		}
	}
	return n
}

func (fx *authFixture) walletsOf(id uuid.UUID) []entity.AccountWallet {
	ws, _ := fx.wallets.ListByAccount(context.Background(), id)
	return ws
}

// ---- PrivyExchange ----

func TestPrivyExchange_NewDID_CreatesAccountProfileWalletAndSession(t *testing.T) {
	fx := newAuthFixture(t)
	mint := fx.withPrivy(t)

	out := mustPrivyEx(t, fx, mint, "did:privy:new", laEmail("an@gmail.com"), laEmbedded(embeddedA))

	if out.AccessToken == "" || out.RefreshToken == "" {
		t.Fatalf("want a session; got %+v", out)
	}
	if len(fx.accounts.accounts) != 1 {
		t.Fatalf("want 1 account; got %d", len(fx.accounts.accounts))
	}
	acct := fx.accounts.accounts[out.Account.ID]
	if acct.Status != entity.StatusActive || acct.Email != "" || acct.DisplayName != "an" {
		t.Fatalf("account = %+v", acct)
	}
	p, ok := fx.privy.byDID["did:privy:new"]
	if !ok || p.AccountID != acct.ID || p.ContactEmail != "an@gmail.com" || len(p.LinkedMethods) != 1 {
		t.Fatalf("privy row = %+v", p)
	}
	prof, err := fx.profiles.GetByAccountID(context.Background(), acct.ID)
	if err != nil || !prof.EmailVerified {
		t.Fatalf("profile = %+v err=%v (contact email present → email_verified)", prof, err)
	}
	if roles := fx.rbac.accountRoles[acct.ID]; len(roles) != 1 || roles[0] != "CLIENT" {
		t.Fatalf("roles = %v", roles)
	}

	ws := fx.walletsOf(acct.ID)
	lower := strings.ToLower(embeddedA)
	if len(ws) != 1 || ws[0].WalletAddress != lower || ws[0].WalletType != "embedded" ||
		ws[0].ChainID != 43113 || !ws[0].IsPrimary || ws[0].VerifiedAt == nil {
		t.Fatalf("wallets = %+v", ws)
	}
	if acct.PrimaryWallet != lower {
		t.Fatalf("primary wallet = %q", acct.PrimaryWallet)
	}

	var reg map[string]any
	for _, e := range fx.outbox.events {
		if e.RoutingKey == "auth.account.registered" {
			_ = json.Unmarshal(e.Payload, &reg)
		}
	}
	if v, ok := reg["email"]; !ok || v != nil {
		t.Fatalf("auth.account.registered must carry email: null; got %v", reg)
	}
	if fx.countEvents("auth.wallet.linked") != 1 || fx.countEvents("auth.login.succeeded") != 1 {
		t.Fatalf("events = %+v", fx.outbox.events)
	}

	claims, err := fx.tokens.ParseAccessToken(out.AccessToken)
	if err != nil {
		t.Fatal(err)
	}
	if claims.AccountID != acct.ID || len(claims.AMR) != 1 || claims.AMR[0] != "privy" {
		t.Fatalf("claims sub=%s amr=%v", claims.AccountID, claims.AMR)
	}
	if !fx.audit.has("privy.registered") || !fx.audit.has("login.success") {
		t.Fatalf("audit = %v", fx.audit.actions)
	}
	if len(fx.mail.mails) != 0 {
		t.Fatalf("first login sends no mail; got %+v", fx.mail.mails)
	}
}

func TestPrivyExchange_KnownDID_LogsIntoSameAccount(t *testing.T) {
	fx := newAuthFixture(t)
	mint := fx.withPrivy(t)

	first := mustPrivyEx(t, fx, mint, "did:privy:k", laEmail("an@gmail.com"))
	second := mustPrivyEx(t, fx, mint, "did:privy:k", laEmail("an@gmail.com"))

	if first.Account.ID != second.Account.ID {
		t.Fatalf("same DID must reach the same account: %s vs %s", first.Account.ID, second.Account.ID)
	}
	if len(fx.accounts.accounts) != 1 || fx.countEvents("auth.account.registered") != 1 {
		t.Fatalf("accounts=%d registered=%d", len(fx.accounts.accounts), fx.countEvents("auth.account.registered"))
	}
	if fx.audit.has("privy.methods_changed") || len(fx.mail.mails) != 0 {
		t.Fatal("unchanged methods must not be reported")
	}
	if fx.accounts.accounts[first.Account.ID].LastLoginAt == nil {
		t.Fatal("last login not recorded")
	}
}

func TestPrivyExchange_SameEmailDifferentDID_CreatesTwoAccounts(t *testing.T) {
	fx := newAuthFixture(t)
	mint := fx.withPrivy(t)

	a := mustPrivyEx(t, fx, mint, "did:privy:email", laEmail("an@gmail.com"))
	b := mustPrivyEx(t, fx, mint, "did:privy:google", laGoogle("an@gmail.com", "An"))

	if a.Account.ID == b.Account.ID || len(fx.accounts.accounts) != 2 {
		t.Fatalf("Q1: independent Privy users are independent accounts; got %d accounts", len(fx.accounts.accounts))
	}
}

func TestPrivyExchange_SubjectMismatch_Rejected(t *testing.T) {
	fx := newAuthFixture(t)
	mint := fx.withPrivy(t)
	ctx := context.Background()

	cases := map[string][2]string{
		"sub mismatch":   {mint("did:privy:a", nil), mint("did:privy:b", noLinked)},
		"bad access":     {"not.a.jwt", mint("did:privy:a", noLinked)},
		"bad identity":   {mint("did:privy:a", nil), "not.a.jwt"},
		"access missing": {"", mint("did:privy:a", noLinked)},
	}
	for name, c := range cases {
		t.Run(name, func(t *testing.T) {
			out, err := fx.uc.PrivyExchange(ctx, c[0], c[1], privyMeta)
			if !errors.Is(err, ErrInvalidToken) || out != nil {
				t.Fatalf("out=%v err=%v; want ErrInvalidToken", out, err)
			}
		})
	}
	if len(fx.accounts.accounts) != 0 || len(fx.refresh.tokens) != 0 {
		t.Fatal("a rejected exchange must not create anything")
	}
}

// I1 (R24): an identity token alone (it travels in the privy-id-token cookie)
// or an access token alone must not mint a session, nor wipe the snapshot.
func TestPrivyExchange_TokenKindsSwapped_RejectedSnapshotKept(t *testing.T) {
	fx := newAuthFixture(t)
	mint := fx.withPrivy(t)
	mustPrivyEx(t, fx, mint, "did:privy:k", laEmail("an@gmail.com"))
	sessions := len(fx.refresh.tokens)

	identity := mint("did:privy:k", []map[string]any{laEmail("an@gmail.com")})
	access := mint("did:privy:k", nil)
	for name, c := range map[string][2]string{
		"identity as access":  {identity, identity},
		"access as identity":  {access, access},
		"both kinds reversed": {identity, access},
	} {
		t.Run(name, func(t *testing.T) {
			out, err := fx.uc.PrivyExchange(context.Background(), c[0], c[1], privyMeta)
			if !errors.Is(err, ErrInvalidToken) || out != nil {
				t.Fatalf("session=%v err=%v; want ErrInvalidToken", out != nil, err)
			}
		})
	}
	if p := fx.privy.byDID["did:privy:k"]; p.ContactEmail != "an@gmail.com" || len(p.LinkedMethods) != 1 {
		t.Fatalf("snapshot overwritten: %+v", p)
	}
	if len(fx.refresh.tokens) != sessions || len(fx.mail.mails) != 0 {
		t.Fatalf("refresh=%d mails=%d", len(fx.refresh.tokens), len(fx.mail.mails))
	}
}

func TestPrivyExchange_NotConfigured(t *testing.T) {
	fx := newAuthFixture(t) // no withPrivy: verifier nil
	if _, err := fx.uc.PrivyExchange(context.Background(), "a", "b", privyMeta); !errors.Is(err, ErrPrivyNotConfigured) {
		t.Fatalf("exchange err = %v", err)
	}
	if _, err := fx.uc.PrivySync(context.Background(), uuid.New(), "b", privyMeta); !errors.Is(err, ErrPrivyNotConfigured) {
		t.Fatalf("sync err = %v", err)
	}
}

func TestPrivyExchange_BannedAccount_ReturnsErrAccountBanned(t *testing.T) {
	fx := newAuthFixture(t)
	mint := fx.withPrivy(t)
	out := mustPrivyEx(t, fx, mint, "did:privy:ban", laEmail("an@gmail.com"))
	fx.accounts.accounts[out.Account.ID].Status = entity.StatusBanned

	if _, err := privyEx(fx, mint, "did:privy:ban", laEmail("an@gmail.com")); !errors.Is(err, ErrAccountBanned) {
		t.Fatalf("err = %v", err)
	}
	if len(fx.refresh.tokens) != 1 {
		t.Fatalf("no new session for a banned account; refresh tokens = %d", len(fx.refresh.tokens))
	}
}

func TestPrivyExchange_SuspendedAccount_ReturnsErrAccountSuspended(t *testing.T) {
	fx := newAuthFixture(t)
	mint := fx.withPrivy(t)
	out := mustPrivyEx(t, fx, mint, "did:privy:sus", laEmail("an@gmail.com"))
	fx.accounts.accounts[out.Account.ID].Status = entity.StatusSuspended

	if _, err := privyEx(fx, mint, "did:privy:sus", laEmail("an@gmail.com")); !errors.Is(err, ErrAccountSuspended) {
		t.Fatalf("err = %v", err)
	}
	if len(fx.refresh.tokens) != 1 {
		t.Fatalf("no new session for a suspended account; refresh tokens = %d", len(fx.refresh.tokens))
	}
}

func TestPrivyExchange_TOTPEnabled_ReturnsMFAToken(t *testing.T) {
	fx := newAuthFixture(t)
	mint := fx.withPrivy(t)
	out := mustPrivyEx(t, fx, mint, "did:privy:mfa", laEmail("an@gmail.com"))
	fx.accounts.accounts[out.Account.ID].TOTPEnabled = true

	out = mustPrivyEx(t, fx, mint, "did:privy:mfa", laEmail("an@gmail.com"))
	if !out.MFARequired || out.MFAToken == "" || out.AccessToken != "" || out.RefreshToken != "" {
		t.Fatalf("want mfa step only; got %+v", out)
	}
	if len(fx.refresh.tokens) != 1 {
		t.Fatalf("no session before MFA; refresh tokens = %d", len(fx.refresh.tokens))
	}
}

func TestPrivyExchange_ConcurrentFirstLogin_OneAccount(t *testing.T) {
	fx := newAuthFixture(t)
	mint := fx.withPrivy(t)
	// The other tab already committed account + privy row; our first read
	// missed it, so our insert collides.
	winner := &entity.Account{ID: uuid.New(), Status: entity.StatusActive, TokenVersion: 1}
	fx.accounts.accounts[winner.ID] = winner
	fx.privy.byDID["did:privy:race"] = &entity.PrivyIdentity{
		AccountID: winner.ID, DID: "did:privy:race",
		LinkedMethods: []entity.LinkedMethod{{Type: "email", Label: "an@gmail.com"}},
	}
	fx.privy.missNext = 1

	out := mustPrivyEx(t, fx, mint, "did:privy:race", laEmail("an@gmail.com"))

	if out.Account.ID != winner.ID || out.AccessToken == "" {
		t.Fatalf("must log into the winner's account; got %+v", out.Account)
	}
	if len(fx.accounts.accounts) != 1 || len(fx.profiles.byID) != 0 || fx.countEvents("auth.account.registered") != 0 {
		t.Fatalf("losing insert must roll back: accounts=%d profiles=%d registered=%d",
			len(fx.accounts.accounts), len(fx.profiles.byID), fx.countEvents("auth.account.registered"))
	}
}

func TestPrivyExchange_EmbeddedWalletOwnedElsewhere_LoginSucceedsWalletSkipped(t *testing.T) {
	fx := newAuthFixture(t)
	mint := fx.withPrivy(t)
	other := uuid.New()
	if err := fx.wallets.Create(context.Background(), &entity.AccountWallet{
		AccountID: other, WalletAddress: embeddedA, WalletType: "metamask", ChainID: 43113, IsPrimary: true,
	}); err != nil {
		t.Fatal(err)
	}

	out := mustPrivyEx(t, fx, mint, "did:privy:w", laEmail("an@gmail.com"), laEmbedded(embeddedA))
	if out.AccessToken == "" || out.Account.PrimaryWallet != "" || len(fx.walletsOf(out.Account.ID)) != 0 {
		t.Fatalf("wallet of another account must be skipped; out=%+v", out.Account)
	}
	if fx.countAudit("privy.wallet_conflict") != 1 || fx.countEvents("auth.wallet.linked") != 0 {
		t.Fatalf("audit=%v", fx.audit.actions)
	}

	// Same on the known-DID path.
	if _, err := privyEx(fx, mint, "did:privy:w", laEmail("an@gmail.com"), laEmbedded(embeddedA)); err != nil {
		t.Fatalf("second login: %v", err)
	}
	if fx.countAudit("privy.wallet_conflict") != 2 || len(fx.walletsOf(other)) != 1 {
		t.Fatalf("audit=%v other wallets=%d", fx.audit.actions, len(fx.walletsOf(other)))
	}
}

func TestPrivyExchange_NoEmbeddedWallet_NoWalletRow(t *testing.T) {
	fx := newAuthFixture(t)
	mint := fx.withPrivy(t)
	out := mustPrivyEx(t, fx, mint, "did:privy:nw", laEmail("an@gmail.com"))
	if len(fx.wallets.wallets) != 0 || out.Account.PrimaryWallet != "" || fx.countEvents("auth.wallet.linked") != 0 {
		t.Fatalf("wallets=%d", len(fx.wallets.wallets))
	}
}

func TestPrivyExchange_MethodsChanged_NotifiesContactEmail(t *testing.T) {
	fx := newAuthFixture(t)
	mint := fx.withPrivy(t)
	mustPrivyEx(t, fx, mint, "did:privy:m", laEmail("an@gmail.com"))

	access, identity := mint("did:privy:m", nil), mint("did:privy:m", []map[string]any{laEmail("an@gmail.com"), laGitHub("anvo")})
	if _, err := fx.uc.PrivyExchange(context.Background(), access, identity, privyMeta); err != nil {
		t.Fatal(err)
	}
	if len(fx.mail.mails) != 1 {
		t.Fatalf("want 1 notice; got %+v", fx.mail.mails)
	}
	m := fx.mail.mails[0]
	if m.To != "an@gmail.com" || m.Subject != "Phương thức đăng nhập Prova đã thay đổi" {
		t.Fatalf("mail = %+v", m)
	}
	if strings.Contains(m.Body, access) || strings.Contains(m.Body, identity) {
		t.Fatal("tokens must never appear in mail")
	}
	if !fx.audit.has("privy.methods_changed") {
		t.Fatalf("audit = %v", fx.audit.actions)
	}
	if p := fx.privy.byDID["did:privy:m"]; len(p.LinkedMethods) != 2 || p.LinkedMethods[1].Type != "github_oauth" {
		t.Fatalf("snapshot not updated: %+v", p)
	}

	// A label change on the same provider is a change too.
	mustPrivyEx(t, fx, mint, "did:privy:m", laEmail("an@gmail.com"), laGitHub("anvo2"))
	if len(fx.mail.mails) != 2 || fx.countAudit("privy.methods_changed") != 2 {
		t.Fatalf("label change: mails=%d", len(fx.mail.mails))
	}
}

// M1: the same methods in another order are no change: no mail, no audit.
func TestPrivyExchange_MethodsReordered_NoNotice(t *testing.T) {
	fx := newAuthFixture(t)
	mint := fx.withPrivy(t)
	mustPrivyEx(t, fx, mint, "did:privy:o", laGitHub("anvo"), laEmail("an@gmail.com"))
	mustPrivyEx(t, fx, mint, "did:privy:o", laEmail("an@gmail.com"), laGitHub("anvo"))

	if len(fx.mail.mails) != 0 || fx.audit.has("privy.methods_changed") {
		t.Fatalf("reorder reported as a change: mails=%d audit=%v", len(fx.mail.mails), fx.audit.actions)
	}
}

func TestPrivyExchange_NoContactEmail_NoMailNoError(t *testing.T) {
	fx := newAuthFixture(t)
	mint := fx.withPrivy(t)
	mustPrivyEx(t, fx, mint, "did:privy:gh", laGitHub("anvo"))
	mustPrivyEx(t, fx, mint, "did:privy:gh", laGitHub("anvo"), laGoogle("", "Chi"))

	if len(fx.mail.mails) != 0 {
		t.Fatalf("no contact email → no mail; got %+v", fx.mail.mails)
	}
	if !fx.audit.has("privy.methods_changed") {
		t.Fatal("change must still be audited")
	}
}

func TestPrivyExchange_NoticeMailFails_LoginStillSucceeds(t *testing.T) {
	fx := newAuthFixture(t)
	mint := fx.withPrivy(t)
	mustPrivyEx(t, fx, mint, "did:privy:f", laEmail("an@gmail.com"))
	fx.uc.mail = failingSender{}

	out := mustPrivyEx(t, fx, mint, "did:privy:f", laEmail("an@gmail.com"), laGitHub("anvo"))
	if out.AccessToken == "" || !fx.audit.has("privy.notice_failed") {
		t.Fatalf("out=%+v audit=%v", out, fx.audit.actions)
	}
}

func TestPrivyExchange_LongDisplayName_Truncated(t *testing.T) {
	fx := newAuthFixture(t)
	mint := fx.withPrivy(t)
	long := strings.Repeat("Ễ", 60) // 180 bytes

	out := mustPrivyEx(t, fx, mint, "did:privy:long", laGoogle("an@gmail.com", long))
	name := fx.accounts.accounts[out.Account.ID].DisplayName
	if len(name) > maxDisplayName || !utf8.ValidString(name) || !strings.HasPrefix(long, name) || name == "" {
		t.Fatalf("display name %q (%d bytes)", name, len(name))
	}
	if prof, _ := fx.profiles.GetByAccountID(context.Background(), out.Account.ID); prof.DisplayName != name {
		t.Fatalf("profile display name %q", prof.DisplayName)
	}
}

// C1 (R23): an embedded wallet is persisted as verified, so SIWE with its
// exported key used to mint a session past TOTP. It signs in through Privy only.
func TestWalletVerify_EmbeddedWallet_ReturnsErrEmbeddedWalletUsePrivy(t *testing.T) {
	fx := newAuthFixture(t)
	mint := fx.withPrivy(t)
	out := mustPrivyEx(t, fx, mint, "did:privy:emb", laEmail("an@gmail.com"), laEmbedded(addr1))
	sessions := len(fx.refresh.tokens)

	for _, totp := range []bool{false, true} {
		fx.accounts.accounts[out.Account.ID].TOTPEnabled = totp
		msg, err := fx.uc.WalletNonce(context.Background(), addr1, 43113)
		if err != nil {
			t.Fatal(err)
		}
		res, err := fx.uc.WalletVerify(context.Background(), msg, signSIWE(t, msg, key1), "", privyMeta)
		if !errors.Is(err, ErrEmbeddedWalletUsePrivy) || res != nil {
			t.Fatalf("totp=%v: session=%v err=%v; want ErrEmbeddedWalletUsePrivy", totp, res != nil, err)
		}
	}
	if len(fx.refresh.tokens) != sessions || fx.countAudit("login.success") != 1 {
		t.Fatalf("no session may be issued: refresh=%d audit=%v", len(fx.refresh.tokens), fx.audit.actions)
	}
}

// ---- PrivySync ----

func TestPrivySync_DIDOfOtherAccount_Rejected(t *testing.T) {
	fx := newAuthFixture(t)
	mint := fx.withPrivy(t)
	a := mustPrivyEx(t, fx, mint, "did:privy:a", laEmail("a@x.com"))
	mustPrivyEx(t, fx, mint, "did:privy:b", laEmail("b@x.com"))
	ctx := context.Background()

	if _, err := fx.uc.PrivySync(ctx, a.Account.ID, mint("did:privy:b", noLinked), privyMeta); !errors.Is(err, ErrPrivyIdentityMismatch) {
		t.Fatalf("other account's DID: err = %v", err)
	}
	if _, err := fx.uc.PrivySync(ctx, uuid.New(), mint("did:privy:a", noLinked), privyMeta); !errors.Is(err, ErrPrivyIdentityMismatch) {
		t.Fatalf("account without Privy: err = %v", err)
	}
	if _, err := fx.uc.PrivySync(ctx, a.Account.ID, "not.a.jwt", privyMeta); !errors.Is(err, ErrInvalidToken) {
		t.Fatalf("bad token: err = %v", err)
	}
	if fx.privy.byDID["did:privy:a"].AccountID != a.Account.ID {
		t.Fatal("mapping must be untouched")
	}
}

func TestPrivySync_NewEmbeddedWallet_AttachedOnce(t *testing.T) {
	fx := newAuthFixture(t)
	mint := fx.withPrivy(t)
	out := mustPrivyEx(t, fx, mint, "did:privy:s", laEmail("an@gmail.com"))
	id := out.Account.ID

	for i := 0; i < 2; i++ {
		methods, err := fx.uc.PrivySync(context.Background(), id,
			mint("did:privy:s", []map[string]any{laEmail("an@gmail.com"), laEmbedded(embeddedB)}), privyMeta)
		if err != nil {
			t.Fatalf("sync %d: %v", i, err)
		}
		if len(methods) != 1 || methods[0].Type != "email" {
			t.Fatalf("methods = %+v", methods)
		}
	}
	ws := fx.walletsOf(id)
	if len(ws) != 1 || ws[0].WalletAddress != strings.ToLower(embeddedB) || !ws[0].IsPrimary || ws[0].WalletType != "embedded" {
		t.Fatalf("wallets = %+v", ws)
	}
	if fx.accounts.accounts[id].PrimaryWallet != strings.ToLower(embeddedB) || fx.countEvents("auth.wallet.linked") != 1 {
		t.Fatalf("primary=%q linked events=%d", fx.accounts.accounts[id].PrimaryWallet, fx.countEvents("auth.wallet.linked"))
	}
}

func TestPrivySync_EmbeddedWalletNotPrimaryWhenAccountHasWallet(t *testing.T) {
	fx := newAuthFixture(t)
	mint := fx.withPrivy(t)
	out := mustPrivyEx(t, fx, mint, "did:privy:p", laEmail("an@gmail.com"))
	id := out.Account.ID
	ext := "0x" + strings.Repeat("9", 40)
	if err := fx.wallets.Create(context.Background(), &entity.AccountWallet{AccountID: id, WalletAddress: ext, WalletType: "metamask", IsPrimary: true}); err != nil {
		t.Fatal(err)
	}
	fx.accounts.accounts[id].PrimaryWallet = ext

	if _, err := fx.uc.PrivySync(context.Background(), id,
		mint("did:privy:p", []map[string]any{laEmail("an@gmail.com"), laEmbedded(embeddedB)}), privyMeta); err != nil {
		t.Fatal(err)
	}
	for _, w := range fx.walletsOf(id) {
		if w.WalletType == "embedded" && w.IsPrimary {
			t.Fatal("embedded wallet must not displace the existing primary")
		}
	}
	if len(fx.walletsOf(id)) != 2 || fx.accounts.accounts[id].PrimaryWallet != ext {
		t.Fatalf("wallets=%+v primary=%q", fx.walletsOf(id), fx.accounts.accounts[id].PrimaryWallet)
	}
}
