package usecase

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
)

// Extra branch coverage for the auth flows: resend, idempotency, silent paths.

func TestRegister_MissingFields_Rejected(t *testing.T) {
	fx := newAuthFixture(t)
	if err := fx.uc.Register(context.Background(), RegisterInput{Email: "", Password: testPassword}); !errors.Is(err, ErrInvalidCredentials) {
		t.Fatalf("want ErrInvalidCredentials for missing email; got %v", err)
	}
	if err := fx.uc.Register(context.Background(), RegisterInput{Email: "a@b.c", Password: ""}); !errors.Is(err, ErrInvalidCredentials) {
		t.Fatalf("want ErrInvalidCredentials for missing password; got %v", err)
	}
}

func TestRegister_UsernameTaken_Conflict(t *testing.T) {
	fx := newAuthFixture(t)
	if err := fx.uc.Register(context.Background(), RegisterInput{
		Email: "alice@example.com", Password: testPassword, Username: "alice",
	}); err != nil {
		t.Fatalf("register: %v", err)
	}
	err := fx.uc.Register(context.Background(), RegisterInput{
		Email: "other@example.com", Password: testPassword, Username: "alice",
	})
	if !errors.Is(err, ErrUsernameTaken) {
		t.Fatalf("want ErrUsernameTaken; got %v", err)
	}
}

func TestResendOTP_PendingAccount_SendsFreshCode(t *testing.T) {
	fx := newAuthFixture(t)
	if err := fx.uc.Register(context.Background(), RegisterInput{Email: "alice@example.com", Password: testPassword}); err != nil {
		t.Fatalf("register: %v", err)
	}
	first := otpRe.FindString(fx.mail.last(t).Body)

	if err := fx.uc.ResendOTP(context.Background(), "alice@example.com"); err != nil {
		t.Fatalf("resend: %v", err)
	}
	second := otpRe.FindString(fx.mail.last(t).Body)
	if second == "" {
		t.Fatal("resend must email a code")
	}
	// The fresh code must be the one that verifies (old is overwritten).
	if err := fx.uc.VerifyEmail(context.Background(), "alice@example.com", second); err != nil {
		t.Fatalf("verify with resent code: %v", err)
	}
	_ = first
}

func TestResendOTP_UnknownOrActiveAccount_Silent(t *testing.T) {
	fx := newAuthFixture(t)
	if err := fx.uc.ResendOTP(context.Background(), "ghost@example.com"); err != nil {
		t.Fatalf("unknown email must be silent: %v", err)
	}
	fx.registerAndVerify(t, "alice@example.com")
	mails := len(fx.mail.mails)
	if err := fx.uc.ResendOTP(context.Background(), "alice@example.com"); err != nil {
		t.Fatalf("active account must be silent: %v", err)
	}
	if len(fx.mail.mails) != mails {
		t.Fatal("no OTP may be sent to an already-verified account")
	}
}

func TestVerifyEmail_AlreadyVerified_Idempotent(t *testing.T) {
	fx := newAuthFixture(t)
	fx.registerAndVerify(t, "alice@example.com")
	if err := fx.uc.VerifyEmail(context.Background(), "alice@example.com", "123456"); err != nil {
		t.Fatalf("verify on active account must be a no-op; got %v", err)
	}
}

func TestVerifyEmail_UnknownEmail_GenericError(t *testing.T) {
	fx := newAuthFixture(t)
	if err := fx.uc.VerifyEmail(context.Background(), "ghost@example.com", "123456"); !errors.Is(err, ErrOTPInvalid) {
		t.Fatalf("want ErrOTPInvalid (no enumeration); got %v", err)
	}
}

func TestLogin_DeletedAccount_InvalidCredentials(t *testing.T) {
	fx := newAuthFixture(t)
	acct := fx.registerAndVerify(t, "alice@example.com")
	fx.accounts.accounts[acct.ID].Status = entity.StatusDeleted

	if _, err := fx.uc.Login(context.Background(), "alice@example.com", testPassword, SessionMeta{}); !errors.Is(err, ErrInvalidCredentials) {
		t.Fatalf("deleted account must look like bad credentials; got %v", err)
	}
}

func TestLogin_LegacyBanFlags_Rejected(t *testing.T) {
	fx := newAuthFixture(t)
	acct := fx.registerAndVerify(t, "alice@example.com")
	fx.accounts.accounts[acct.ID].OnChainBanned = true

	if _, err := fx.uc.Login(context.Background(), "alice@example.com", testPassword, SessionMeta{}); !errors.Is(err, ErrAccountBanned) {
		t.Fatalf("on_chain_banned must block login; got %v", err)
	}
}

func TestLogout_UnknownRefreshToken_StillDenylistsJTI(t *testing.T) {
	fx := newAuthFixture(t)
	exp := time.Now().Add(10 * time.Minute)
	if err := fx.uc.Logout(context.Background(), "no-such-token", "some-jti", exp); err != nil {
		t.Fatalf("logout with unknown refresh must not fail: %v", err)
	}
	if !fx.uc.IsTokenDenied(context.Background(), "some-jti") {
		t.Fatal("jti must be denylisted regardless of refresh token state")
	}
}

func TestLogout_ExpiredAccessToken_NotDenylisted(t *testing.T) {
	fx := newAuthFixture(t)
	if err := fx.uc.Logout(context.Background(), "", "stale-jti", time.Now().Add(-time.Minute)); err != nil {
		t.Fatalf("logout: %v", err)
	}
	if fx.uc.IsTokenDenied(context.Background(), "stale-jti") {
		t.Fatal("already-expired token needs no denylist entry")
	}
}

func TestForgotPassword_BannedAccount_Silent(t *testing.T) {
	fx := newAuthFixture(t)
	acct := fx.registerAndVerify(t, "alice@example.com")
	fx.accounts.accounts[acct.ID].Status = entity.StatusBanned
	mails := len(fx.mail.mails)

	if err := fx.uc.ForgotPassword(context.Background(), "alice@example.com"); err != nil {
		t.Fatalf("must be silent: %v", err)
	}
	if len(fx.mail.mails) != mails {
		t.Fatal("banned account must not receive a reset link")
	}
}

func TestResetPassword_GarbageToken_Invalid(t *testing.T) {
	fx := newAuthFixture(t)
	if err := fx.uc.ResetPassword(context.Background(), "garbage", testPassword); !errors.Is(err, ErrInvalidToken) {
		t.Fatalf("want ErrInvalidToken; got %v", err)
	}
}
