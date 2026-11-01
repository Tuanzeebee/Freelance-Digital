package usecase

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/token"
)

// addSession stores a live refresh token and returns its raw value and row.
func (fx *authFixture) addSession(t *testing.T, accountID uuid.UUID) (string, *entity.RefreshToken) {
	t.Helper()
	raw := uuid.NewString()
	tok := &entity.RefreshToken{
		ID: uuid.New(), AccountID: accountID, FamilyID: uuid.New(),
		TokenHash: token.HashRefreshToken(raw), ExpiresAt: time.Now().Add(time.Hour),
	}
	if err := fx.refresh.Create(context.Background(), tok); err != nil {
		t.Fatalf("session: %v", err)
	}
	return raw, tok
}

// nextStep moves the clock past the step enroll2FA spent, so a new code is not a replay.
func (fx *authFixture) nextStep() {
	base := time.Now().UTC()
	fx.uc.now = func() time.Time { return base.Add(totpPeriod * time.Second) }
}

func TestTOTPDisable_ValidRefresh_RevokesOnlyOtherSessions(t *testing.T) {
	fx := newAuthFixture(t)
	acct, secret, _ := fx.enroll2FA(t, "alice@example.com")
	raw, own := fx.addSession(t, acct.ID)
	_, other := fx.addSession(t, acct.ID)
	fx.nextStep()

	if err := fx.uc.TOTPDisable(context.Background(), acct.ID, fx.totpCode(t, secret, 0), raw, SessionMeta{}); err != nil {
		t.Fatalf("disable: %v", err)
	}
	if fx.refresh.tokens[own.ID].RevokedAt != nil {
		t.Fatal("the caller's session must stay")
	}
	if fx.refresh.tokens[other.ID].RevokedAt == nil {
		t.Fatal("other sessions must be signed out")
	}
}

func TestTOTPDisable_UnknownOrForeignRefresh_RevokesEverySession(t *testing.T) {
	for name, raw := range map[string]func(fx *authFixture) string{
		"none":    func(*authFixture) string { return "" },
		"unknown": func(*authFixture) string { return "not-a-token" },
		"foreign": func(fx *authFixture) string { r, _ := fx.addSession(t, uuid.New()); return r },
	} {
		t.Run(name, func(t *testing.T) {
			fx := newAuthFixture(t)
			acct, secret, _ := fx.enroll2FA(t, "alice@example.com")
			_, own := fx.addSession(t, acct.ID)
			fx.nextStep()
			if err := fx.uc.TOTPDisable(context.Background(), acct.ID, fx.totpCode(t, secret, 0), raw(fx), SessionMeta{}); err != nil {
				t.Fatalf("disable: %v", err)
			}
			if fx.refresh.tokens[own.ID].RevokedAt == nil {
				t.Fatal("without a provable own session every session must be revoked")
			}
		})
	}
}

func TestTOTPDisable_TooManyWrongCodes_LocksAccount(t *testing.T) {
	fx := newAuthFixture(t)
	acct, _, _ := fx.enroll2FA(t, "alice@example.com")
	for i := 0; i < mfaMaxAttempts; i++ {
		if err := fx.uc.TOTPDisable(context.Background(), acct.ID, "000000", "", SessionMeta{}); !errors.Is(err, ErrMFACodeInvalid) {
			t.Fatalf("attempt %d: want ErrMFACodeInvalid; got %v", i, err)
		}
	}
	if err := fx.uc.TOTPDisable(context.Background(), acct.ID, "000000", "", SessionMeta{}); !errors.Is(err, ErrAccountLocked) {
		t.Fatalf("want ErrAccountLocked; got %v", err)
	}
	if !fx.accounts.accounts[acct.ID].TOTPEnabled {
		t.Fatal("2FA must stay on")
	}
	if fx.accounts.accounts[acct.ID].LockedUntil == nil {
		t.Fatal("account must be locked")
	}
}

func TestStepUp_SharesAttemptsWithLogin(t *testing.T) {
	fx := newAuthFixture(t)
	acct, _, _ := fx.enroll2FA(t, "alice@example.com")
	for i := 0; i < mfaMaxAttempts; i++ {
		if _, err := fx.uc.RegenerateRecoveryCodes(context.Background(), acct.ID, "000000", SessionMeta{}); !errors.Is(err, ErrMFACodeInvalid) {
			t.Fatalf("attempt %d: %v", i, err)
		}
	}
	mfaToken := fx.loginForMFA(t, "alice@example.com")
	if _, err := fx.uc.MFAVerify(context.Background(), mfaToken, "000000", SessionMeta{}); !errors.Is(err, ErrAccountLocked) {
		t.Fatalf("login must inherit the spent attempts; got %v", err)
	}
}

func TestStepUp_Success_ResetsAttempts(t *testing.T) {
	fx := newAuthFixture(t)
	acct, secret, _ := fx.enroll2FA(t, "alice@example.com")
	for i := 0; i < mfaMaxAttempts-1; i++ {
		_, _ = fx.uc.RegenerateRecoveryCodes(context.Background(), acct.ID, "000000", SessionMeta{})
	}
	fx.nextStep()
	if _, err := fx.uc.RegenerateRecoveryCodes(context.Background(), acct.ID, fx.totpCode(t, secret, 0), SessionMeta{}); err != nil {
		t.Fatalf("regenerate: %v", err)
	}
	if _, err := fx.uc.RegenerateRecoveryCodes(context.Background(), acct.ID, "000000", SessionMeta{}); !errors.Is(err, ErrMFACodeInvalid) {
		t.Fatalf("the counter must restart after a good code; got %v", err)
	}
}

func TestRegenerateRecoveryCodes_ReplacesOldCodes(t *testing.T) {
	fx := newAuthFixture(t)
	acct, secret, old := fx.enroll2FA(t, "alice@example.com")
	fx.nextStep()

	fresh, err := fx.uc.RegenerateRecoveryCodes(context.Background(), acct.ID, fx.totpCode(t, secret, 0), SessionMeta{})
	if err != nil {
		t.Fatalf("regenerate: %v", err)
	}
	if len(fresh) != recoveryCodeCount {
		t.Fatalf("want %d codes; got %d", recoveryCodeCount, len(fresh))
	}
	if !fx.outbox.has("auth.2fa.recovery_regenerated") {
		t.Fatal("missing auth.2fa.recovery_regenerated event")
	}
	if _, err := fx.uc.RegenerateRecoveryCodes(context.Background(), acct.ID, old[0], SessionMeta{}); !errors.Is(err, ErrMFACodeInvalid) {
		t.Fatalf("an old code must stop working; got %v", err)
	}
	if _, err := fx.uc.RegenerateRecoveryCodes(context.Background(), acct.ID, fresh[0], SessionMeta{}); err != nil {
		t.Fatalf("a new code must work: %v", err)
	}
}

func TestRegenerateRecoveryCodes_NotEnabled_Rejected(t *testing.T) {
	fx := newAuthFixture(t)
	acct := fx.registerAndVerify(t, "alice@example.com")
	if _, err := fx.uc.RegenerateRecoveryCodes(context.Background(), acct.ID, "123456", SessionMeta{}); !errors.Is(err, ErrTOTPNotSetup) {
		t.Fatalf("want ErrTOTPNotSetup; got %v", err)
	}
}

func TestGetTOTPStatus_ReflectsCodesLeft(t *testing.T) {
	fx := newAuthFixture(t)
	acct := fx.registerAndVerify(t, "alice@example.com")
	off, err := fx.uc.GetTOTPStatus(context.Background(), acct.ID)
	if err != nil || off.Enabled || off.EnabledAt != nil || off.RecoveryCodesRemaining != 0 {
		t.Fatalf("off: %+v err=%v", off, err)
	}
	fx2 := newAuthFixture(t)
	on, _, codes := fx2.enroll2FA(t, "bob@example.com")
	mfaToken := fx2.loginForMFA(t, "bob@example.com")
	if _, err := fx2.uc.MFAVerify(context.Background(), mfaToken, codes[0], SessionMeta{}); err != nil {
		t.Fatalf("spend a code: %v", err)
	}
	st, err := fx2.uc.GetTOTPStatus(context.Background(), on.ID)
	if err != nil {
		t.Fatalf("status: %v", err)
	}
	if !st.Enabled || st.EnabledAt == nil || st.RecoveryCodesRemaining != recoveryCodeCount-1 {
		t.Fatalf("on: %+v", st)
	}
}
