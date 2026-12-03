package usecase

import (
	"context"
	"encoding/json"
	"errors"
	"regexp"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	appcrypto "github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/crypto"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/repository"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/token"

	"golang.org/x/crypto/bcrypt"
)

// ---- Fakes specific to the auth flows ----

type fakeRefreshRepo struct {
	tokens map[uuid.UUID]*entity.RefreshToken
	byHash map[string]uuid.UUID
}

func newFakeRefreshRepo() *fakeRefreshRepo {
	return &fakeRefreshRepo{
		tokens: map[uuid.UUID]*entity.RefreshToken{},
		byHash: map[string]uuid.UUID{},
	}
}

func (f *fakeRefreshRepo) Create(_ context.Context, t *entity.RefreshToken) error {
	if t.ID == uuid.Nil {
		t.ID = uuid.New()
	}
	if t.FamilyID == uuid.Nil {
		t.FamilyID = t.ID
	}
	if t.TokenVersion == 0 {
		t.TokenVersion = 1
	}
	if t.CreatedAt.IsZero() {
		t.CreatedAt = time.Now().UTC()
	}
	cp := *t
	f.tokens[t.ID] = &cp
	f.byHash[t.TokenHash] = t.ID
	return nil
}

func (f *fakeRefreshRepo) GetByHash(_ context.Context, hash string) (*entity.RefreshToken, error) {
	id, ok := f.byHash[hash]
	if !ok {
		return nil, repository.ErrNotFound
	}
	return f.tokens[id], nil
}

func (f *fakeRefreshRepo) MarkUsed(_ context.Context, id uuid.UUID, at time.Time) error {
	if t, ok := f.tokens[id]; ok && t.UsedAt == nil {
		u := at
		t.UsedAt = &u
	}
	return nil
}

func (f *fakeRefreshRepo) SuccessorUsed(_ context.Context, id uuid.UUID) (bool, error) {
	for _, t := range f.tokens {
		if t.PrevID != nil && *t.PrevID == id && (t.UsedAt != nil || t.RevokedAt != nil) {
			return true, nil
		}
	}
	return false, nil
}

func (f *fakeRefreshRepo) Revoke(_ context.Context, id uuid.UUID) error {
	if t, ok := f.tokens[id]; ok && t.RevokedAt == nil {
		now := time.Now().UTC()
		t.RevokedAt = &now
	}
	return nil
}

func (f *fakeRefreshRepo) RevokeFamily(_ context.Context, familyID uuid.UUID) error {
	now := time.Now().UTC()
	for _, t := range f.tokens {
		if t.FamilyID == familyID && t.RevokedAt == nil {
			rev := now
			t.RevokedAt = &rev
		}
	}
	return nil
}

func (f *fakeRefreshRepo) RevokeOtherFamilies(_ context.Context, accountID, keepFamily uuid.UUID) error {
	for _, t := range f.tokens {
		if t.AccountID == accountID && t.FamilyID != keepFamily && t.RevokedAt == nil {
			now := time.Now()
			t.RevokedAt = &now
		}
	}
	return nil
}

func (f *fakeRefreshRepo) RevokeAllForAccount(_ context.Context, accountID uuid.UUID) error {
	now := time.Now().UTC()
	for _, t := range f.tokens {
		if t.AccountID == accountID && t.RevokedAt == nil {
			rev := now
			t.RevokedAt = &rev
		}
	}
	return nil
}

type fakeCodeStore struct {
	m map[string]string
}

func newFakeCodeStore() *fakeCodeStore { return &fakeCodeStore{m: map[string]string{}} }

func (f *fakeCodeStore) Set(_ context.Context, key, value string, _ time.Duration) error {
	f.m[key] = value
	return nil
}

func (f *fakeCodeStore) Get(_ context.Context, key string) (string, error) {
	return f.m[key], nil
}

func (f *fakeCodeStore) GetDel(_ context.Context, key string) (string, error) {
	v := f.m[key]
	delete(f.m, key)
	return v, nil
}

func (f *fakeCodeStore) Del(_ context.Context, key string) error {
	delete(f.m, key)
	return nil
}

func (f *fakeCodeStore) Incr(_ context.Context, key string, _ time.Duration) (int64, error) {
	cur, _ := strconv.ParseInt(f.m[key], 10, 64)
	cur++
	f.m[key] = strconv.FormatInt(cur, 10)
	return cur, nil
}

type capturedMail struct {
	To, Subject, Body string
}

type fakeSender struct {
	mails []capturedMail
}

func (f *fakeSender) Send(_ context.Context, to, subject, body string) error {
	f.mails = append(f.mails, capturedMail{To: to, Subject: subject, Body: body})
	return nil
}

func (f *fakeSender) last(t *testing.T) capturedMail {
	t.Helper()
	if len(f.mails) == 0 {
		t.Fatal("expected at least one email sent")
	}
	return f.mails[len(f.mails)-1]
}

type fakeOutboxRepo struct {
	events []entity.OutboxEvent
}

func (f *fakeOutboxRepo) Insert(_ context.Context, routingKey string, payload any) error {
	body, err := json.Marshal(payload)
	if err != nil {
		return err
	}
	f.events = append(f.events, entity.OutboxEvent{ID: uuid.New(), RoutingKey: routingKey, Payload: body})
	return nil
}

func (f *fakeOutboxRepo) FetchUnpublished(_ context.Context, limit int) ([]entity.OutboxEvent, error) {
	if len(f.events) > limit {
		return f.events[:limit], nil
	}
	return f.events, nil
}

func (f *fakeOutboxRepo) MarkPublished(_ context.Context, _ []uuid.UUID) error { return nil }

func (f *fakeOutboxRepo) has(routingKey string) bool {
	for _, e := range f.events {
		if e.RoutingKey == routingKey {
			return true
		}
	}
	return false
}

type fakeAudit struct {
	actions []string
}

func (f *fakeAudit) Enqueue(log entity.AuditLog) { f.actions = append(f.actions, log.Action) }

func (f *fakeAudit) has(action string) bool {
	for _, a := range f.actions {
		if a == action {
			return true
		}
	}
	return false
}

// fakeTx satisfies repository.Tx by running the callback with the same fakes
// (no real transaction — unit tests assert on end state only).
type fakeTx struct {
	repos repository.Repos
}

func (f fakeTx) WithinTx(_ context.Context, fn func(r repository.Repos) error) error {
	return fn(f.repos)
}

// ---- Fixture ----

type authFixture struct {
	uc       *AuthUsecase
	accounts *fakeAccountRepo
	rbac     *fakeRBACRepo
	refresh  *fakeRefreshRepo
	outbox   *fakeOutboxRepo
	wallets  *fakeWalletRepo
	totp     *fakeTOTPRepo
	profiles *fakeProfileRepo
	codes    *fakeCodeStore
	mail     *fakeSender
	audit    *fakeAudit
	tokens   *token.Service
	privy    *fakePrivyRepo // set by withPrivy
}

func newAuthFixture(t *testing.T) *authFixture {
	t.Helper()
	accts := newFakeAccountRepo()
	rbac := newFakeRBACRepo()
	refresh := newFakeRefreshRepo()
	outbox := &fakeOutboxRepo{}
	wallets := newFakeWalletRepo()
	totpRepo := newFakeTOTPRepo()
	profiles := newFakeProfileRepo()
	codes := newFakeCodeStore()
	mail := &fakeSender{}
	audit := &fakeAudit{}
	tokens, _, err := token.NewService(token.Config{AccessTTL: 15 * time.Minute})
	if err != nil {
		t.Fatalf("token service: %v", err)
	}
	keyB64, err := appcrypto.GenerateAEADKey()
	if err != nil {
		t.Fatalf("aead key: %v", err)
	}
	cipher, err := appcrypto.NewAEAD(keyB64)
	if err != nil {
		t.Fatalf("aead: %v", err)
	}
	uc := NewAuthUsecase(AuthDeps{
		Accounts: accts,
		Refresh:  refresh,
		RBAC:     rbac,
		Outbox:   outbox,
		Wallets:  wallets,
		TOTP:     totpRepo,
		Tx: fakeTx{repos: repository.Repos{
			Accounts: accts, RBAC: rbac, Refresh: refresh, Outbox: outbox, Wallets: wallets, TOTP: totpRepo,
			Profiles: profiles,
		}},
		Tokens:       tokens,
		Codes:        codes,
		Mail:         mail,
		Audit:        audit,
		TOTPCipher:   cipher,
		RefreshTTL:   7 * 24 * time.Hour,
		DefaultRole:  "CLIENT",
		AppURL:       "http://localhost:3000",
		SIWEDomain:   "localhost:3000",
		SIWEURI:      "http://localhost:3000",
		SIWEChainIDs: []int64{43113, 43114},
	})
	return &authFixture{
		uc: uc, accounts: accts, rbac: rbac, refresh: refresh,
		outbox: outbox, wallets: wallets, totp: totpRepo, profiles: profiles,
		codes: codes, mail: mail, audit: audit, tokens: tokens,
	}
}

const testPassword = "kQ9#vLm2xTz8wp"

var otpRe = regexp.MustCompile(`[0-9]{6}`)

func (fx *authFixture) registerAndVerify(t *testing.T, email string) *entity.Account {
	t.Helper()
	if err := fx.uc.Register(context.Background(), RegisterInput{Email: email, Password: testPassword}); err != nil {
		t.Fatalf("register failed: %v", err)
	}
	otp := otpRe.FindString(fx.mail.last(t).Body)
	if otp == "" {
		t.Fatalf("no OTP found in mail body: %q", fx.mail.last(t).Body)
	}
	if err := fx.uc.VerifyEmail(context.Background(), email, otp); err != nil {
		t.Fatalf("verify failed: %v", err)
	}
	acct, err := fx.accounts.GetByEmail(context.Background(), email)
	if err != nil {
		t.Fatalf("account lookup: %v", err)
	}
	return acct
}

// ---- Register (auth-1) ----

func TestRegister_Success_PendingAccountWithClientRoleAndOTP(t *testing.T) {
	fx := newAuthFixture(t)

	if err := fx.uc.Register(context.Background(), RegisterInput{
		Email: "alice@example.com", Password: testPassword,
	}); err != nil {
		t.Fatalf("unexpected err: %v", err)
	}

	acct, err := fx.accounts.GetByEmail(context.Background(), "alice@example.com")
	if err != nil {
		t.Fatalf("account not created: %v", err)
	}
	if acct.Status != entity.StatusPendingVerification {
		t.Fatalf("want pending_verification; got %s", acct.Status)
	}
	if !strings.HasPrefix(acct.PasswordHash, "$argon2id$") {
		t.Fatalf("password must be argon2id; got %q", acct.PasswordHash[:12])
	}
	if roles := fx.rbac.accountRoles[acct.ID]; len(roles) != 1 || roles[0] != "CLIENT" {
		t.Fatalf("want CLIENT default role (spec §15); got %v", roles)
	}
	if len(fx.refresh.tokens) != 0 {
		t.Fatal("register must NOT issue tokens before verification")
	}
	if !fx.outbox.has("auth.account.registered") {
		t.Fatal("missing auth.account.registered outbox event")
	}
	if otpRe.FindString(fx.mail.last(t).Body) == "" {
		t.Fatal("OTP email not sent")
	}
	if fx.codes.m[otpKey(acct.ID)] == "" {
		t.Fatal("OTP hash not stored")
	}
}

func TestRegister_DuplicateEmail_SilentlyAcceptsAndWarnsOwner(t *testing.T) {
	fx := newAuthFixture(t)
	fx.registerAndVerify(t, "alice@example.com")
	mailsBefore := len(fx.mail.mails)

	if err := fx.uc.Register(context.Background(), RegisterInput{
		Email: "alice@example.com", Password: testPassword,
	}); err != nil {
		t.Fatalf("duplicate register must not error (anti-enumeration §6.2): %v", err)
	}
	if len(fx.accounts.accounts) != 1 {
		t.Fatalf("no second account may be created; got %d", len(fx.accounts.accounts))
	}
	warn := fx.mail.last(t)
	if len(fx.mail.mails) != mailsBefore+1 || otpRe.FindString(warn.Body) != "" {
		t.Fatalf("owner must get a warning mail without OTP; got %+v", warn)
	}
}

func TestRegister_WeakPassword_Rejected(t *testing.T) {
	fx := newAuthFixture(t)
	for _, pw := range []string{"short1", "1234567890" /* common list */} {
		err := fx.uc.Register(context.Background(), RegisterInput{Email: "bob@example.com", Password: pw})
		if !errors.Is(err, appcrypto.ErrWeakPassword) {
			t.Fatalf("password %q: want ErrWeakPassword; got %v", pw, err)
		}
	}
}

// ---- Verify email (auth-1) ----

func TestVerifyEmail_Success_ActivatesAccount(t *testing.T) {
	fx := newAuthFixture(t)
	acct := fx.registerAndVerify(t, "alice@example.com")

	if acct.Status != entity.StatusActive {
		t.Fatalf("want active; got %s", acct.Status)
	}
	if acct.EmailVerifiedAt == nil {
		t.Fatal("email_verified_at must be set")
	}
	if !fx.outbox.has("auth.account.verified") {
		t.Fatal("missing auth.account.verified event")
	}
}

func TestVerifyEmail_WrongOTP_FiveAttempts_InvalidatesCode(t *testing.T) {
	fx := newAuthFixture(t)
	if err := fx.uc.Register(context.Background(), RegisterInput{Email: "alice@example.com", Password: testPassword}); err != nil {
		t.Fatalf("register: %v", err)
	}
	correct := otpRe.FindString(fx.mail.last(t).Body)

	wrong := "000000"
	if wrong == correct {
		wrong = "000001"
	}
	for i := 0; i < 5; i++ {
		if err := fx.uc.VerifyEmail(context.Background(), "alice@example.com", wrong); !errors.Is(err, ErrOTPInvalid) {
			t.Fatalf("attempt %d: want ErrOTPInvalid; got %v", i+1, err)
		}
	}
	// 6th attempt with the CORRECT code must fail — code invalidated (§4).
	if err := fx.uc.VerifyEmail(context.Background(), "alice@example.com", correct); !errors.Is(err, ErrOTPInvalid) {
		t.Fatalf("correct OTP after 5 failures must be rejected; got %v", err)
	}
}

// ---- Login (auth-2) ----

func TestLogin_Success_ReturnsTokensWithAMRAndTV(t *testing.T) {
	fx := newAuthFixture(t)
	acct := fx.registerAndVerify(t, "alice@example.com")

	out, err := fx.uc.Login(context.Background(), "alice@example.com", testPassword, SessionMeta{IP: "1.2.3.4"})
	if err != nil {
		t.Fatalf("login failed: %v", err)
	}
	if out.AccessToken == "" || out.RefreshToken == "" {
		t.Fatal("expected token pair")
	}
	claims, err := fx.tokens.ParseAccessToken(out.AccessToken)
	if err != nil {
		t.Fatalf("access token invalid: %v", err)
	}
	if claims.AccountID != acct.ID {
		t.Fatal("subject mismatch")
	}
	if len(claims.AMR) != 1 || claims.AMR[0] != "pwd" {
		t.Fatalf("want amr=[pwd]; got %v", claims.AMR)
	}
	if claims.TokenVersion != acct.TokenVersion {
		t.Fatalf("tv mismatch: %d vs %d", claims.TokenVersion, acct.TokenVersion)
	}
	if !fx.outbox.has("auth.login.succeeded") {
		t.Fatal("missing auth.login.succeeded event")
	}
}

func TestLogin_UnknownEmail_InvalidCredentials(t *testing.T) {
	fx := newAuthFixture(t)
	_, err := fx.uc.Login(context.Background(), "ghost@example.com", testPassword, SessionMeta{})
	if !errors.Is(err, ErrInvalidCredentials) {
		t.Fatalf("want ErrInvalidCredentials; got %v", err)
	}
}

func TestLogin_PendingVerification_Rejected(t *testing.T) {
	fx := newAuthFixture(t)
	if err := fx.uc.Register(context.Background(), RegisterInput{Email: "alice@example.com", Password: testPassword}); err != nil {
		t.Fatalf("register: %v", err)
	}
	_, err := fx.uc.Login(context.Background(), "alice@example.com", testPassword, SessionMeta{})
	if !errors.Is(err, ErrEmailNotVerified) {
		t.Fatalf("want ErrEmailNotVerified; got %v", err)
	}
}

func TestLogin_BannedAndSuspended_Rejected(t *testing.T) {
	fx := newAuthFixture(t)
	acct := fx.registerAndVerify(t, "alice@example.com")

	fx.accounts.accounts[acct.ID].Status = entity.StatusBanned
	if _, err := fx.uc.Login(context.Background(), "alice@example.com", testPassword, SessionMeta{}); !errors.Is(err, ErrAccountBanned) {
		t.Fatalf("want ErrAccountBanned; got %v", err)
	}
	fx.accounts.accounts[acct.ID].Status = entity.StatusSuspended
	if _, err := fx.uc.Login(context.Background(), "alice@example.com", testPassword, SessionMeta{}); !errors.Is(err, ErrAccountSuspended) {
		t.Fatalf("want ErrAccountSuspended; got %v", err)
	}
}

func TestLogin_TenWrongPasswords_LocksAccount(t *testing.T) {
	fx := newAuthFixture(t)
	acct := fx.registerAndVerify(t, "alice@example.com")

	for i := 0; i < maxFailedLogins; i++ {
		if _, err := fx.uc.Login(context.Background(), "alice@example.com", "wrong-password!", SessionMeta{}); !errors.Is(err, ErrInvalidCredentials) {
			t.Fatalf("attempt %d: want ErrInvalidCredentials; got %v", i+1, err)
		}
	}
	if fx.accounts.accounts[acct.ID].LockedUntil == nil {
		t.Fatal("account must be locked after 10 failures (§6.4)")
	}
	// Correct password while locked → 423-style error.
	if _, err := fx.uc.Login(context.Background(), "alice@example.com", testPassword, SessionMeta{}); !errors.Is(err, ErrAccountLocked) {
		t.Fatalf("want ErrAccountLocked; got %v", err)
	}
	if !fx.audit.has("login.locked") {
		t.Fatal("lockout must be audited")
	}
}

func TestLogin_SuccessResetsFailedCounter(t *testing.T) {
	fx := newAuthFixture(t)
	acct := fx.registerAndVerify(t, "alice@example.com")

	for i := 0; i < 3; i++ {
		_, _ = fx.uc.Login(context.Background(), "alice@example.com", "wrong-password!", SessionMeta{})
	}
	if fx.accounts.accounts[acct.ID].FailedLoginCount != 3 {
		t.Fatalf("want 3 failures recorded; got %d", fx.accounts.accounts[acct.ID].FailedLoginCount)
	}
	if _, err := fx.uc.Login(context.Background(), "alice@example.com", testPassword, SessionMeta{}); err != nil {
		t.Fatalf("login: %v", err)
	}
	if fx.accounts.accounts[acct.ID].FailedLoginCount != 0 {
		t.Fatal("success must reset failed_login_count")
	}
}

func TestLogin_LegacyBcryptHash_UpgradedToArgon2id(t *testing.T) {
	fx := newAuthFixture(t)
	legacy, _ := bcrypt.GenerateFromPassword([]byte(testPassword), bcrypt.MinCost)
	id := uuid.New()
	fx.accounts.accounts[id] = &entity.Account{
		ID: id, Email: "old@example.com", PasswordHash: string(legacy),
		Status: entity.StatusActive, TokenVersion: 1,
	}

	if _, err := fx.uc.Login(context.Background(), "old@example.com", testPassword, SessionMeta{}); err != nil {
		t.Fatalf("legacy login failed: %v", err)
	}
	if !strings.HasPrefix(fx.accounts.accounts[id].PasswordHash, "$argon2id$") {
		t.Fatal("bcrypt hash must be lazily rehashed to argon2id")
	}
}

func TestLogin_TOTPEnabled_ReturnsMFATokenNotSession(t *testing.T) {
	fx := newAuthFixture(t)
	acct := fx.registerAndVerify(t, "alice@example.com")
	fx.accounts.accounts[acct.ID].TOTPEnabled = true

	out, err := fx.uc.Login(context.Background(), "alice@example.com", testPassword, SessionMeta{})
	if err != nil {
		t.Fatalf("login: %v", err)
	}
	if !out.MFARequired || out.MFAToken == "" {
		t.Fatalf("want mfa_required + mfa_token; got %+v", out)
	}
	if out.AccessToken != "" || out.RefreshToken != "" {
		t.Fatal("spec §4: MUST NOT return tokens when totp_enabled")
	}
	if len(fx.refresh.tokens) != 0 {
		t.Fatal("no refresh token may be issued before MFA verification")
	}
}

// ---- Refresh rotation + reuse detection (auth-5) ----

func TestRefresh_RotatesWithinFamily(t *testing.T) {
	fx := newAuthFixture(t)
	fx.registerAndVerify(t, "alice@example.com")
	login, err := fx.uc.Login(context.Background(), "alice@example.com", testPassword, SessionMeta{})
	if err != nil {
		t.Fatalf("login: %v", err)
	}

	out, err := fx.uc.Refresh(context.Background(), login.RefreshToken, SessionMeta{})
	if err != nil {
		t.Fatalf("refresh: %v", err)
	}
	if out.RefreshToken == login.RefreshToken {
		t.Fatal("rotation must issue a new refresh token")
	}

	oldID := fx.refresh.byHash[token.HashRefreshToken(login.RefreshToken)]
	newID := fx.refresh.byHash[token.HashRefreshToken(out.RefreshToken)]
	oldTok, newTok := fx.refresh.tokens[oldID], fx.refresh.tokens[newID]
	if oldTok.UsedAt == nil {
		t.Fatal("old token must be marked used_at")
	}
	if newTok.FamilyID != oldTok.FamilyID {
		t.Fatal("rotated token must stay in the same family")
	}
	if newTok.PrevID == nil || *newTok.PrevID != oldTok.ID {
		t.Fatal("prev_id chain broken")
	}
}

func TestRefresh_Reuse_AfterSuccessorUsed_RevokesWholeFamily(t *testing.T) {
	fx := newAuthFixture(t)
	fx.registerAndVerify(t, "alice@example.com")
	login, _ := fx.uc.Login(context.Background(), "alice@example.com", testPassword, SessionMeta{})
	rotated, err := fx.uc.Refresh(context.Background(), login.RefreshToken, SessionMeta{})
	if err != nil {
		t.Fatalf("refresh: %v", err)
	}
	// The real client moved on with the successor...
	latest, err := fx.uc.Refresh(context.Background(), rotated.RefreshToken, SessionMeta{})
	if err != nil {
		t.Fatalf("refresh successor: %v", err)
	}

	// ...so the first token coming back, even within the grace window, is a theft signal.
	_, err = fx.uc.Refresh(context.Background(), login.RefreshToken, SessionMeta{})
	if !errors.Is(err, ErrTokenReused) {
		t.Fatalf("want ErrTokenReused; got %v", err)
	}
	if _, err := fx.uc.Refresh(context.Background(), latest.RefreshToken, SessionMeta{}); !errors.Is(err, ErrInvalidToken) {
		t.Fatalf("the newest token of the family must be revoked too; got %v", err)
	}
	if !fx.audit.has("refresh.reuse_detected") {
		t.Fatal("reuse must be audited")
	}
}

func TestRefresh_ReuseWithinGrace_SuccessorUnused_IssuesAnotherSuccessor(t *testing.T) {
	// The browser lost the response (reload mid-request, two tabs): the successor never arrived.
	fx := newAuthFixture(t)
	fx.registerAndVerify(t, "alice@example.com")
	login, _ := fx.uc.Login(context.Background(), "alice@example.com", testPassword, SessionMeta{})
	lost, err := fx.uc.Refresh(context.Background(), login.RefreshToken, SessionMeta{})
	if err != nil {
		t.Fatalf("refresh: %v", err)
	}
	usedAt := time.Now().UTC()
	fx.uc.now = func() time.Time { return usedAt.Add(refreshReuseGrace - time.Second) }

	again, err := fx.uc.Refresh(context.Background(), login.RefreshToken, SessionMeta{})
	if err != nil {
		t.Fatalf("a replay within the grace window must rotate again; got %v", err)
	}
	if again.RefreshToken == lost.RefreshToken || again.RefreshToken == login.RefreshToken {
		t.Fatal("the replay must get a fresh refresh token")
	}
	oldID := fx.refresh.byHash[token.HashRefreshToken(login.RefreshToken)]
	newTok := fx.refresh.tokens[fx.refresh.byHash[token.HashRefreshToken(again.RefreshToken)]]
	if newTok.PrevID == nil || *newTok.PrevID != oldID || newTok.FamilyID != fx.refresh.tokens[oldID].FamilyID {
		t.Fatal("the replayed token's new successor must stay in its family chain")
	}
	if !fx.audit.has("refresh.reuse_within_grace") || fx.audit.has("refresh.reuse_detected") {
		t.Fatal("a grace replay is audited as such, not as theft")
	}
	// The other tab may still hold the first successor: it keeps working.
	if _, err := fx.uc.Refresh(context.Background(), lost.RefreshToken, SessionMeta{}); err != nil {
		t.Fatalf("the first successor must stay valid; got %v", err)
	}
}

func TestRefresh_ReuseWithinGrace_AfterLogout_DoesNotReviveTheSession(t *testing.T) {
	fx := newAuthFixture(t)
	fx.registerAndVerify(t, "alice@example.com")
	login, _ := fx.uc.Login(context.Background(), "alice@example.com", testPassword, SessionMeta{})
	rotated, err := fx.uc.Refresh(context.Background(), login.RefreshToken, SessionMeta{})
	if err != nil {
		t.Fatalf("refresh: %v", err)
	}
	if err := fx.uc.Logout(context.Background(), rotated.RefreshToken, "", time.Time{}); err != nil {
		t.Fatalf("logout: %v", err)
	}
	if _, err := fx.uc.Refresh(context.Background(), login.RefreshToken, SessionMeta{}); !errors.Is(err, ErrTokenReused) {
		t.Fatalf("a signed-out session must not come back through its parent token; got %v", err)
	}
}

func TestRefresh_ReuseAfterGrace_RevokesWholeFamily(t *testing.T) {
	fx := newAuthFixture(t)
	fx.registerAndVerify(t, "alice@example.com")
	login, _ := fx.uc.Login(context.Background(), "alice@example.com", testPassword, SessionMeta{})
	rotated, err := fx.uc.Refresh(context.Background(), login.RefreshToken, SessionMeta{})
	if err != nil {
		t.Fatalf("refresh: %v", err)
	}
	usedAt := time.Now().UTC()
	fx.uc.now = func() time.Time { return usedAt.Add(refreshReuseGrace + time.Second) }

	// Replay the ALREADY-USED token after the window → theft signal.
	_, err = fx.uc.Refresh(context.Background(), login.RefreshToken, SessionMeta{})
	if !errors.Is(err, ErrTokenReused) {
		t.Fatalf("want ErrTokenReused; got %v", err)
	}
	// The whole family — including the fresh successor — must be dead.
	newID := fx.refresh.byHash[token.HashRefreshToken(rotated.RefreshToken)]
	if fx.refresh.tokens[newID].RevokedAt == nil {
		t.Fatal("successor token must be revoked with its family")
	}
	if _, err := fx.uc.Refresh(context.Background(), rotated.RefreshToken, SessionMeta{}); !errors.Is(err, ErrInvalidToken) {
		t.Fatalf("revoked successor must be unusable; got %v", err)
	}
	if !fx.audit.has("refresh.reuse_detected") {
		t.Fatal("reuse must be audited")
	}
}

func TestRefresh_AfterLogout_Rejected(t *testing.T) {
	fx := newAuthFixture(t)
	fx.registerAndVerify(t, "alice@example.com")
	login, _ := fx.uc.Login(context.Background(), "alice@example.com", testPassword, SessionMeta{})

	if err := fx.uc.Logout(context.Background(), login.RefreshToken, "", time.Time{}); err != nil {
		t.Fatalf("logout: %v", err)
	}
	if _, err := fx.uc.Refresh(context.Background(), login.RefreshToken, SessionMeta{}); !errors.Is(err, ErrInvalidToken) {
		t.Fatalf("want ErrInvalidToken after logout; got %v", err)
	}
}

func TestRefresh_TokenVersionMismatch_Rejected(t *testing.T) {
	fx := newAuthFixture(t)
	acct := fx.registerAndVerify(t, "alice@example.com")
	login, _ := fx.uc.Login(context.Background(), "alice@example.com", testPassword, SessionMeta{})

	fx.accounts.accounts[acct.ID].TokenVersion = 2 // ban flow bumps this

	if _, err := fx.uc.Refresh(context.Background(), login.RefreshToken, SessionMeta{}); !errors.Is(err, ErrInvalidToken) {
		t.Fatalf("want ErrInvalidToken on tv mismatch; got %v", err)
	}
}

func TestRefresh_BannedAccount_Rejected(t *testing.T) {
	fx := newAuthFixture(t)
	acct := fx.registerAndVerify(t, "alice@example.com")
	login, _ := fx.uc.Login(context.Background(), "alice@example.com", testPassword, SessionMeta{})

	fx.accounts.accounts[acct.ID].Status = entity.StatusBanned
	if _, err := fx.uc.Refresh(context.Background(), login.RefreshToken, SessionMeta{}); !errors.Is(err, ErrAccountBanned) {
		t.Fatalf("guardAccountLoginable must run on refresh; got %v", err)
	}
}

// ---- Logout (auth-6) ----

func TestLogout_RevokesRefreshAndDenylistsJTI(t *testing.T) {
	fx := newAuthFixture(t)
	fx.registerAndVerify(t, "alice@example.com")
	login, _ := fx.uc.Login(context.Background(), "alice@example.com", testPassword, SessionMeta{})
	claims, _ := fx.tokens.ParseAccessToken(login.AccessToken)

	if err := fx.uc.Logout(context.Background(), login.RefreshToken, claims.ID, claims.ExpiresAt.Time); err != nil {
		t.Fatalf("logout: %v", err)
	}
	id := fx.refresh.byHash[token.HashRefreshToken(login.RefreshToken)]
	if fx.refresh.tokens[id].RevokedAt == nil {
		t.Fatal("refresh token must be revoked")
	}
	if !fx.uc.IsTokenDenied(context.Background(), claims.ID) {
		t.Fatal("access token jti must be denylisted")
	}
}

func TestLogoutAll_RevokesEverySession(t *testing.T) {
	fx := newAuthFixture(t)
	acct := fx.registerAndVerify(t, "alice@example.com")
	_, _ = fx.uc.Login(context.Background(), "alice@example.com", testPassword, SessionMeta{})
	_, _ = fx.uc.Login(context.Background(), "alice@example.com", testPassword, SessionMeta{})

	if err := fx.uc.LogoutAll(context.Background(), acct.ID, "", time.Time{}); err != nil {
		t.Fatalf("logout-all: %v", err)
	}
	for _, tok := range fx.refresh.tokens {
		if tok.AccountID == acct.ID && tok.RevokedAt == nil {
			t.Fatalf("token %s still active", tok.ID)
		}
	}
}

// ---- Forgot / reset password (auth-7) ----

func TestForgotPassword_UnknownEmail_SilentSuccess(t *testing.T) {
	fx := newAuthFixture(t)
	if err := fx.uc.ForgotPassword(context.Background(), "ghost@example.com"); err != nil {
		t.Fatalf("must be silent for unknown email (§6.2); got %v", err)
	}
	if len(fx.mail.mails) != 0 {
		t.Fatal("no mail may be sent for unknown email")
	}
}

func TestResetPassword_FullFlow_RevokesAllSessionsAndIsSingleUse(t *testing.T) {
	fx := newAuthFixture(t)
	acct := fx.registerAndVerify(t, "alice@example.com")
	login, _ := fx.uc.Login(context.Background(), "alice@example.com", testPassword, SessionMeta{})

	if err := fx.uc.ForgotPassword(context.Background(), "alice@example.com"); err != nil {
		t.Fatalf("forgot: %v", err)
	}
	body := fx.mail.last(t).Body
	idx := strings.Index(body, "token=")
	if idx < 0 {
		t.Fatalf("reset link missing in mail: %q", body)
	}
	rawToken := strings.Fields(body[idx+len("token="):])[0]

	const newPassword = "aV3ry-l0ng-new-passw0rd"
	if err := fx.uc.ResetPassword(context.Background(), rawToken, newPassword); err != nil {
		t.Fatalf("reset: %v", err)
	}
	// Every refresh token is dead (spec §4).
	id := fx.refresh.byHash[token.HashRefreshToken(login.RefreshToken)]
	if fx.refresh.tokens[id].RevokedAt == nil {
		t.Fatal("reset must revoke all refresh tokens")
	}
	if !fx.outbox.has("auth.password.changed") {
		t.Fatal("missing auth.password.changed event")
	}
	// Old password dead, new password works.
	if _, err := fx.uc.Login(context.Background(), "alice@example.com", testPassword, SessionMeta{}); !errors.Is(err, ErrInvalidCredentials) {
		t.Fatalf("old password must fail; got %v", err)
	}
	if _, err := fx.uc.Login(context.Background(), "alice@example.com", newPassword, SessionMeta{}); err != nil {
		t.Fatalf("new password must work: %v", err)
	}
	_ = acct
	// Token is single-use.
	if err := fx.uc.ResetPassword(context.Background(), rawToken, newPassword); !errors.Is(err, ErrInvalidToken) {
		t.Fatalf("second use must fail; got %v", err)
	}
}

func TestResetPassword_WeakPassword_Rejected(t *testing.T) {
	fx := newAuthFixture(t)
	if err := fx.uc.ResetPassword(context.Background(), "whatever", "short"); !errors.Is(err, appcrypto.ErrWeakPassword) {
		t.Fatalf("want ErrWeakPassword; got %v", err)
	}
}
