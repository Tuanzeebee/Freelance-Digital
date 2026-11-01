package usecase

// 2FA tests — spec §10.2 cases 6–9 at the usecase level, plus the §10.1 unit
// requirements: TOTP verify with an injected clock and a fixed RFC 6238
// vector, replay rejection, recovery-code single-use.

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/pquerna/otp/totp"

	appcrypto "github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/crypto"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/repository"
)

// ---- fake TOTP repository ----

type fakeTOTPRepo struct {
	secrets  map[uuid.UUID]*entity.TOTPSecret
	recovery map[uuid.UUID]*entity.RecoveryCode
}

func newFakeTOTPRepo() *fakeTOTPRepo {
	return &fakeTOTPRepo{
		secrets:  map[uuid.UUID]*entity.TOTPSecret{},
		recovery: map[uuid.UUID]*entity.RecoveryCode{},
	}
}

func (f *fakeTOTPRepo) UpsertSecret(_ context.Context, accountID uuid.UUID, secretEnc, nonce []byte) error {
	f.secrets[accountID] = &entity.TOTPSecret{
		AccountID: accountID, SecretEncrypted: secretEnc, Nonce: nonce, CreatedAt: time.Now().UTC(),
	}
	return nil
}

func (f *fakeTOTPRepo) GetSecret(_ context.Context, accountID uuid.UUID) (*entity.TOTPSecret, error) {
	if s, ok := f.secrets[accountID]; ok {
		return s, nil
	}
	return nil, repository.ErrNotFound
}

func (f *fakeTOTPRepo) ConfirmSecret(_ context.Context, accountID uuid.UUID, at time.Time) error {
	if s, ok := f.secrets[accountID]; ok && s.ConfirmedAt == nil {
		c := at
		s.ConfirmedAt = &c
	}
	return nil
}

func (f *fakeTOTPRepo) SetLastUsedStep(_ context.Context, accountID uuid.UUID, step int64) error {
	if s, ok := f.secrets[accountID]; ok {
		v := step
		s.LastUsedStep = &v
	}
	return nil
}

func (f *fakeTOTPRepo) DeleteSecret(_ context.Context, accountID uuid.UUID) error {
	delete(f.secrets, accountID)
	return nil
}

func (f *fakeTOTPRepo) InsertRecoveryCodes(_ context.Context, accountID uuid.UUID, hashes []string) error {
	for _, h := range hashes {
		id := uuid.New()
		f.recovery[id] = &entity.RecoveryCode{ID: id, AccountID: accountID, CodeHash: h}
	}
	return nil
}

func (f *fakeTOTPRepo) ListUnusedRecoveryCodes(_ context.Context, accountID uuid.UUID) ([]entity.RecoveryCode, error) {
	var out []entity.RecoveryCode
	for _, c := range f.recovery {
		if c.AccountID == accountID && c.UsedAt == nil {
			out = append(out, *c)
		}
	}
	return out, nil
}

func (f *fakeTOTPRepo) MarkRecoveryCodeUsed(_ context.Context, id uuid.UUID, at time.Time) error {
	if c, ok := f.recovery[id]; ok && c.UsedAt == nil {
		u := at
		c.UsedAt = &u
	}
	return nil
}

func (f *fakeTOTPRepo) DeleteRecoveryCodes(_ context.Context, accountID uuid.UUID) error {
	for id, c := range f.recovery {
		if c.AccountID == accountID {
			delete(f.recovery, id)
		}
	}
	return nil
}

// enroll2FA runs register→verify→setup→confirm and returns the account, its
// TOTP secret (plaintext) and recovery codes.
func (fx *authFixture) enroll2FA(t *testing.T, emailAddr string) (*entity.Account, string, []string) {
	t.Helper()
	acct := fx.registerAndVerify(t, emailAddr)
	otpauthURL, qr, err := fx.uc.TOTPSetup(context.Background(), acct.ID)
	if err != nil {
		t.Fatalf("setup: %v", err)
	}
	if !strings.HasPrefix(otpauthURL, "otpauth://totp/") || qr == "" {
		t.Fatalf("bad setup output: url=%q qrLen=%d", otpauthURL, len(qr))
	}
	secret := fx.totpSecretPlain(t, acct.ID)
	code := fx.totpCode(t, secret, 0)
	recovery, err := fx.uc.TOTPConfirm(context.Background(), acct.ID, code)
	if err != nil {
		t.Fatalf("confirm: %v", err)
	}
	if len(recovery) != 10 {
		t.Fatalf("want 10 recovery codes; got %d", len(recovery))
	}
	return acct, secret, recovery
}

// totpSecretPlain decrypts the sealed secret straight from the fake repo.
func (fx *authFixture) totpSecretPlain(t *testing.T, accountID uuid.UUID) string {
	t.Helper()
	sec, err := fx.totp.GetSecret(context.Background(), accountID)
	if err != nil {
		t.Fatalf("secret: %v", err)
	}
	plain, err := fx.uc.totpCipher.Decrypt(sec.SecretEncrypted, sec.Nonce)
	if err != nil {
		t.Fatalf("decrypt: %v", err)
	}
	return string(plain)
}

// totpCode generates the code for the fixture clock, offset by deltaSteps.
func (fx *authFixture) totpCode(t *testing.T, secret string, deltaSteps int64) string {
	t.Helper()
	at := time.Unix((fx.uc.now().Unix()/totpPeriod+deltaSteps)*totpPeriod, 0)
	code, err := totp.GenerateCodeCustom(secret, at, totpValidateOpts())
	if err != nil {
		t.Fatalf("generate code: %v", err)
	}
	return code
}

// loginForMFA runs a password login that must yield an mfa_token.
func (fx *authFixture) loginForMFA(t *testing.T, emailAddr string) string {
	t.Helper()
	out, err := fx.uc.Login(context.Background(), emailAddr, testPassword, SessionMeta{})
	if err != nil {
		t.Fatalf("login: %v", err)
	}
	if !out.MFARequired || out.MFAToken == "" {
		t.Fatalf("expected mfa_required; got %+v", out)
	}
	return out.MFAToken
}

// ---- §10.1: fixed RFC 6238 vector (SHA-1, 6 digits, T=59s → "287082") ----

func TestTOTP_RFC6238FixedVector(t *testing.T) {
	fx := newAuthFixture(t)
	const rfcSecret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ" // base32("12345678901234567890")
	fx.uc.now = func() time.Time { return time.Unix(59, 0).UTC() }

	step, ok := fx.uc.matchTOTPStep(rfcSecret, "287082")
	if !ok {
		t.Fatal("RFC 6238 vector must validate")
	}
	if step != 1 { // floor(59/30) = 1
		t.Fatalf("want step 1; got %d", step)
	}
	if _, ok := fx.uc.matchTOTPStep(rfcSecret, "000000"); ok {
		t.Fatal("wrong code must not validate")
	}
}

func TestTOTP_SkewPlusMinusOneStep(t *testing.T) {
	fx := newAuthFixture(t)
	_, secret, _ := fx.enroll2FA(t, "alice@example.com")

	if _, ok := fx.uc.matchTOTPStep(secret, fx.totpCode(t, secret, -1)); !ok {
		t.Fatal("code from previous step must validate (skew -1)")
	}
	if _, ok := fx.uc.matchTOTPStep(secret, fx.totpCode(t, secret, 1)); !ok {
		t.Fatal("code from next step must validate (skew +1)")
	}
	if _, ok := fx.uc.matchTOTPStep(secret, fx.totpCode(t, secret, 2)); ok {
		t.Fatal("code 2 steps ahead must NOT validate")
	}
}

// ---- case 6 covered in auth_usecase_test.go; case 7: correct code → pair ----

func TestMFAVerify_CorrectTOTP_ReturnsTokenPair(t *testing.T) {
	fx := newAuthFixture(t)
	acct, secret, _ := fx.enroll2FA(t, "alice@example.com")

	// Confirm consumed the current step — move one step forward for login.
	base := time.Now().UTC()
	fx.uc.now = func() time.Time { return base.Add(totpPeriod * time.Second) }

	mfaToken := fx.loginForMFA(t, "alice@example.com")
	out, err := fx.uc.MFAVerify(context.Background(), mfaToken, fx.totpCode(t, secret, 0), SessionMeta{})
	if err != nil {
		t.Fatalf("mfa verify: %v", err)
	}
	if out.AccessToken == "" || out.RefreshToken == "" {
		t.Fatal("expected token pair")
	}
	claims, err := fx.tokens.ParseAccessToken(out.AccessToken)
	if err != nil {
		t.Fatalf("claims: %v", err)
	}
	if len(claims.AMR) != 2 || claims.AMR[0] != "pwd" || claims.AMR[1] != "otp" {
		t.Fatalf(`want amr=["pwd","otp"]; got %v`, claims.AMR)
	}
	_ = acct
}

func TestMFAVerify_TOTPReplay_Rejected(t *testing.T) {
	fx := newAuthFixture(t)
	_, secret, _ := fx.enroll2FA(t, "alice@example.com")
	base := time.Now().UTC()
	fx.uc.now = func() time.Time { return base.Add(totpPeriod * time.Second) }

	code := fx.totpCode(t, secret, 0)
	mfaToken := fx.loginForMFA(t, "alice@example.com")
	if _, err := fx.uc.MFAVerify(context.Background(), mfaToken, code, SessionMeta{}); err != nil {
		t.Fatalf("first verify: %v", err)
	}
	// Same still-valid code on a fresh mfa session → §6.5 replay rejection.
	mfaToken2 := fx.loginForMFA(t, "alice@example.com")
	if _, err := fx.uc.MFAVerify(context.Background(), mfaToken2, code, SessionMeta{}); !errors.Is(err, ErrMFACodeInvalid) {
		t.Fatalf("replayed step must fail; got %v", err)
	}
}

// ---- case 8: 5 wrong codes → lock ----

func TestMFAVerify_FiveWrongCodes_LocksAccount(t *testing.T) {
	fx := newAuthFixture(t)
	acct, _, _ := fx.enroll2FA(t, "alice@example.com")
	mfaToken := fx.loginForMFA(t, "alice@example.com")

	for i := 0; i < mfaMaxAttempts; i++ {
		if _, err := fx.uc.MFAVerify(context.Background(), mfaToken, "000000", SessionMeta{}); !errors.Is(err, ErrMFACodeInvalid) {
			t.Fatalf("attempt %d: want ErrMFACodeInvalid; got %v", i+1, err)
		}
	}
	// 6th attempt trips the §7 limit: account locked 15m, token burned.
	if _, err := fx.uc.MFAVerify(context.Background(), mfaToken, "000000", SessionMeta{}); !errors.Is(err, ErrAccountLocked) {
		t.Fatalf("want ErrAccountLocked; got %v", err)
	}
	if fx.accounts.accounts[acct.ID].LockedUntil == nil {
		t.Fatal("locked_until must be set")
	}
	if _, err := fx.uc.Login(context.Background(), "alice@example.com", testPassword, SessionMeta{}); !errors.Is(err, ErrAccountLocked) {
		t.Fatalf("subsequent login must be locked; got %v", err)
	}
}

// ---- case 9: recovery code single-use ----

func TestMFAVerify_RecoveryCode_SingleUse(t *testing.T) {
	fx := newAuthFixture(t)
	_, _, recovery := fx.enroll2FA(t, "alice@example.com")

	mfaToken := fx.loginForMFA(t, "alice@example.com")
	out, err := fx.uc.MFAVerify(context.Background(), mfaToken, recovery[0], SessionMeta{})
	if err != nil {
		t.Fatalf("recovery verify: %v", err)
	}
	claims, _ := fx.tokens.ParseAccessToken(out.AccessToken)
	if len(claims.AMR) != 2 || claims.AMR[1] != "rec" {
		t.Fatalf(`want amr=["pwd","rec"]; got %v`, claims.AMR)
	}

	// Second use of the same code must fail.
	mfaToken2 := fx.loginForMFA(t, "alice@example.com")
	if _, err := fx.uc.MFAVerify(context.Background(), mfaToken2, recovery[0], SessionMeta{}); !errors.Is(err, ErrMFACodeInvalid) {
		t.Fatalf("used recovery code must fail; got %v", err)
	}
	// A different code still works.
	if _, err := fx.uc.MFAVerify(context.Background(), mfaToken2, recovery[1], SessionMeta{}); err != nil {
		t.Fatalf("second recovery code: %v", err)
	}
}

// ---- token lifecycle ----

func TestMFAVerify_GarbageOrExpiredToken_Rejected(t *testing.T) {
	fx := newAuthFixture(t)
	if _, err := fx.uc.MFAVerify(context.Background(), "no-such-token", "123456", SessionMeta{}); !errors.Is(err, ErrMFATokenInvalid) {
		t.Fatalf("want ErrMFATokenInvalid; got %v", err)
	}
}

func TestMFAVerify_TokenConsumedAfterSuccess(t *testing.T) {
	fx := newAuthFixture(t)
	_, secret, _ := fx.enroll2FA(t, "alice@example.com")
	base := time.Now().UTC()
	fx.uc.now = func() time.Time { return base.Add(totpPeriod * time.Second) }

	mfaToken := fx.loginForMFA(t, "alice@example.com")
	if _, err := fx.uc.MFAVerify(context.Background(), mfaToken, fx.totpCode(t, secret, 0), SessionMeta{}); err != nil {
		t.Fatalf("verify: %v", err)
	}
	// Replaying the mfa_token itself must fail even with a fresh code.
	fx.uc.now = func() time.Time { return base.Add(2 * totpPeriod * time.Second) }
	if _, err := fx.uc.MFAVerify(context.Background(), mfaToken, fx.totpCode(t, secret, 0), SessionMeta{}); !errors.Is(err, ErrMFATokenInvalid) {
		t.Fatalf("consumed mfa_token must fail; got %v", err)
	}
}

// ---- setup / confirm / disable ----

func TestTOTPSetup_AlreadyEnabled_Conflict(t *testing.T) {
	fx := newAuthFixture(t)
	acct, _, _ := fx.enroll2FA(t, "alice@example.com")
	if _, _, err := fx.uc.TOTPSetup(context.Background(), acct.ID); !errors.Is(err, ErrTOTPAlreadyEnabled) {
		t.Fatalf("want ErrTOTPAlreadyEnabled; got %v", err)
	}
}

func TestTOTPConfirm_WrongCode_Rejected(t *testing.T) {
	fx := newAuthFixture(t)
	acct := fx.registerAndVerify(t, "alice@example.com")
	if _, _, err := fx.uc.TOTPSetup(context.Background(), acct.ID); err != nil {
		t.Fatalf("setup: %v", err)
	}
	if _, err := fx.uc.TOTPConfirm(context.Background(), acct.ID, "000000"); !errors.Is(err, ErrMFACodeInvalid) {
		t.Fatalf("want ErrMFACodeInvalid; got %v", err)
	}
	if fx.accounts.accounts[acct.ID].TOTPEnabled {
		t.Fatal("2FA must stay off after a failed confirm")
	}
}

func TestTOTPConfirm_WithoutSetup_Rejected(t *testing.T) {
	fx := newAuthFixture(t)
	acct := fx.registerAndVerify(t, "alice@example.com")
	if _, err := fx.uc.TOTPConfirm(context.Background(), acct.ID, "123456"); !errors.Is(err, ErrTOTPNotSetup) {
		t.Fatalf("want ErrTOTPNotSetup; got %v", err)
	}
}

func TestTOTPConfirm_EnablesAndEmitsEvent(t *testing.T) {
	fx := newAuthFixture(t)
	acct, _, _ := fx.enroll2FA(t, "alice@example.com")
	if !fx.accounts.accounts[acct.ID].TOTPEnabled {
		t.Fatal("totp_enabled must be true after confirm")
	}
	if !fx.outbox.has("auth.2fa.enabled") {
		t.Fatal("missing auth.2fa.enabled event")
	}
	sec, _ := fx.totp.GetSecret(context.Background(), acct.ID)
	if sec.ConfirmedAt == nil {
		t.Fatal("secret must be confirmed")
	}
}

func TestTOTPDisable_RequiresStepUp(t *testing.T) {
	fx := newAuthFixture(t)
	acct, secret, _ := fx.enroll2FA(t, "alice@example.com")

	// Wrong code → refused (step-up §6.5).
	if err := fx.uc.TOTPDisable(context.Background(), acct.ID, "000000", "", SessionMeta{}); !errors.Is(err, ErrMFACodeInvalid) {
		t.Fatalf("want ErrMFACodeInvalid; got %v", err)
	}

	base := time.Now().UTC()
	fx.uc.now = func() time.Time { return base.Add(totpPeriod * time.Second) }
	if err := fx.uc.TOTPDisable(context.Background(), acct.ID, fx.totpCode(t, secret, 0), "", SessionMeta{}); err != nil {
		t.Fatalf("disable: %v", err)
	}
	if fx.accounts.accounts[acct.ID].TOTPEnabled {
		t.Fatal("totp_enabled must be false")
	}
	if _, err := fx.totp.GetSecret(context.Background(), acct.ID); !errors.Is(err, repository.ErrNotFound) {
		t.Fatal("secret must be deleted")
	}
	if !fx.outbox.has("auth.2fa.disabled") {
		t.Fatal("missing auth.2fa.disabled event")
	}
	// Login is back to plain password.
	out, err := fx.uc.Login(context.Background(), "alice@example.com", testPassword, SessionMeta{})
	if err != nil || out.MFARequired {
		t.Fatalf("login after disable must be direct: %+v err=%v", out, err)
	}
}

func TestTOTPDisable_NotEnabled_Rejected(t *testing.T) {
	fx := newAuthFixture(t)
	acct := fx.registerAndVerify(t, "alice@example.com")
	if err := fx.uc.TOTPDisable(context.Background(), acct.ID, "123456", "", SessionMeta{}); !errors.Is(err, ErrTOTPNotSetup) {
		t.Fatalf("want ErrTOTPNotSetup; got %v", err)
	}
}

// Guard against accidental plaintext storage (§6.5: KHÔNG lưu plaintext).
func TestTOTPSecret_StoredEncrypted(t *testing.T) {
	fx := newAuthFixture(t)
	acct := fx.registerAndVerify(t, "alice@example.com")
	if _, _, err := fx.uc.TOTPSetup(context.Background(), acct.ID); err != nil {
		t.Fatalf("setup: %v", err)
	}
	sec, _ := fx.totp.GetSecret(context.Background(), acct.ID)
	plain := fx.totpSecretPlain(t, acct.ID)
	if strings.Contains(string(sec.SecretEncrypted), plain) {
		t.Fatal("secret must not be stored in plaintext")
	}
	if len(sec.Nonce) == 0 {
		t.Fatal("nonce must be stored")
	}
	if _, err := appcrypto.NewAEAD("dGhpcyBpcyBub3QgYSB2YWxpZCBrZXk="); err == nil {
		t.Fatal("short AEAD key must be rejected")
	}
}
