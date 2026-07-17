package usecase

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"
)

// Degraded and edge paths for the 2FA flows.

func TestLogin_TOTPEnabled_StoreDown_SurfacesError(t *testing.T) {
	fx := newAuthFixture(t)
	acct := fx.registerAndVerify(t, "alice@example.com")
	fx.accounts.accounts[acct.ID].TOTPEnabled = true

	fx.uc.codes = &failingCodeStore{}
	if _, err := fx.uc.Login(context.Background(), "alice@example.com", testPassword, SessionMeta{}); err == nil {
		t.Fatal("mfa_token storage failure must surface, not silently skip 2FA")
	}
}

func TestVerifyTOTP_NoSecretOrUnconfirmed_Invalid(t *testing.T) {
	fx := newAuthFixture(t)
	acct := fx.registerAndVerify(t, "alice@example.com")

	// No secret at all.
	if err := fx.uc.verifyTOTP(context.Background(), acct.ID, "123456"); !errors.Is(err, ErrMFACodeInvalid) {
		t.Fatalf("no secret: want ErrMFACodeInvalid; got %v", err)
	}
	// Secret exists but was never confirmed — must not authenticate.
	if _, _, err := fx.uc.TOTPSetup(context.Background(), acct.ID); err != nil {
		t.Fatalf("setup: %v", err)
	}
	secret := fx.totpSecretPlain(t, acct.ID)
	if err := fx.uc.verifyTOTP(context.Background(), acct.ID, fx.totpCode(t, secret, 0)); !errors.Is(err, ErrMFACodeInvalid) {
		t.Fatalf("unconfirmed secret: want ErrMFACodeInvalid; got %v", err)
	}
}

func TestTOTPSetup_UnknownAccount_Errors(t *testing.T) {
	fx := newAuthFixture(t)
	if _, _, err := fx.uc.TOTPSetup(context.Background(), uuid.New()); err == nil {
		t.Fatal("unknown account must error")
	}
}

func TestTOTPConfirm_SecondConfirm_Conflict(t *testing.T) {
	fx := newAuthFixture(t)
	acct, secret, _ := fx.enroll2FA(t, "alice@example.com")

	base := time.Now().UTC()
	fx.uc.now = func() time.Time { return base.Add(totpPeriod * time.Second) }
	if _, err := fx.uc.TOTPConfirm(context.Background(), acct.ID, fx.totpCode(t, secret, 0)); !errors.Is(err, ErrTOTPAlreadyEnabled) {
		t.Fatalf("want ErrTOTPAlreadyEnabled; got %v", err)
	}
}

func TestCheckSecondFactor_NormalizesRecoveryInput(t *testing.T) {
	fx := newAuthFixture(t)
	_, _, recovery := fx.enroll2FA(t, "alice@example.com")

	// Lowercase + hyphenated input must still match (codes are base32 upper).
	code := recovery[0]
	messy := " " + code[:5] + "-" + code[5:] + " "
	if _, err := fx.uc.checkSecondFactor(context.Background(),
		fx.mustAccountID(t, "alice@example.com"), messy); err != nil {
		t.Fatalf("normalized recovery code must match: %v", err)
	}
}

func (fx *authFixture) mustAccountID(t *testing.T, emailAddr string) uuid.UUID {
	t.Helper()
	acct, err := fx.accounts.GetByEmail(context.Background(), emailAddr)
	if err != nil {
		t.Fatalf("account: %v", err)
	}
	return acct.ID
}
