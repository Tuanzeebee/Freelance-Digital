package usecase

import (
	"context"
	"errors"
	"testing"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
)

// emailCode runs EmailStart and returns the code from the captured mail.
func (fx *authFixture) emailCode(t *testing.T, emailAddr string) string {
	t.Helper()
	if err := fx.uc.EmailStart(context.Background(), emailAddr); err != nil {
		t.Fatalf("email start: %v", err)
	}
	code := otpRe.FindString(fx.mail.last(t).Body)
	if code == "" {
		t.Fatalf("no code in mail: %q", fx.mail.last(t).Body)
	}
	return code
}

func TestEmailVerify_UnknownEmail_CreatesActiveAccountAndSession(t *testing.T) {
	fx := newAuthFixture(t)
	code := fx.emailCode(t, "New@Example.com")

	out, err := fx.uc.EmailVerify(context.Background(), "new@example.com", code, SessionMeta{})
	if err != nil {
		t.Fatalf("verify: %v", err)
	}
	if out.AccessToken == "" || out.RefreshToken == "" {
		t.Fatal("want a full session")
	}
	acct, err := fx.accounts.GetByEmail(context.Background(), "new@example.com")
	if err != nil {
		t.Fatalf("account not created: %v", err)
	}
	if acct.Status != entity.StatusActive || acct.EmailVerifiedAt == nil || acct.PasswordHash != "" {
		t.Fatalf("want active, verified, passwordless account; got %+v", acct)
	}
	if !fx.outbox.has("auth.account.registered") {
		t.Fatal("registration event missing")
	}
}

func TestEmailVerify_ExistingAccount_LogsInWithoutDuplicate(t *testing.T) {
	fx := newAuthFixture(t)
	existing := fx.registerAndVerify(t, "alice@example.com")
	code := fx.emailCode(t, "alice@example.com")

	out, err := fx.uc.EmailVerify(context.Background(), "alice@example.com", code, SessionMeta{})
	if err != nil {
		t.Fatalf("verify: %v", err)
	}
	if out.Account.ID != existing.ID {
		t.Fatal("must log into the existing account")
	}
	if len(fx.accounts.accounts) != 1 {
		t.Fatalf("want 1 account; got %d", len(fx.accounts.accounts))
	}
}

func TestEmailVerify_PendingPasswordSignup_ActivatesAccount(t *testing.T) {
	fx := newAuthFixture(t)
	if err := fx.uc.Register(context.Background(), RegisterInput{Email: "bob@example.com", Password: testPassword}); err != nil {
		t.Fatalf("register: %v", err)
	}
	code := fx.emailCode(t, "bob@example.com")
	if _, err := fx.uc.EmailVerify(context.Background(), "bob@example.com", code, SessionMeta{}); err != nil {
		t.Fatalf("verify: %v", err)
	}
	acct, _ := fx.accounts.GetByEmail(context.Background(), "bob@example.com")
	if acct.EmailVerifiedAt == nil {
		t.Fatal("email must be marked verified")
	}
}

// A password set by whoever registered the address before its owner proved the mailbox must
// not survive the owner's first email-code sign-in (account pre-hijacking).
func TestEmailVerify_PendingPasswordSignup_DropsUnprovenPassword(t *testing.T) {
	fx := newAuthFixture(t)
	if err := fx.uc.Register(context.Background(), RegisterInput{Email: "victim@example.com", Password: testPassword}); err != nil {
		t.Fatalf("register: %v", err)
	}
	code := fx.emailCode(t, "victim@example.com")
	if _, err := fx.uc.EmailVerify(context.Background(), "victim@example.com", code, SessionMeta{}); err != nil {
		t.Fatalf("verify: %v", err)
	}
	acct, _ := fx.accounts.GetByEmail(context.Background(), "victim@example.com")
	if acct.PasswordHash != "" {
		t.Fatal("the registrant's password must be dropped when the mailbox owner activates by email code")
	}
	if _, err := fx.uc.Login(context.Background(), "victim@example.com", testPassword, SessionMeta{}); err == nil {
		t.Fatal("the pre-set password must no longer sign in")
	}
}

func TestEmailVerify_WrongCode_ReturnsOTPInvalid(t *testing.T) {
	fx := newAuthFixture(t)
	code := fx.emailCode(t, "a@example.com")
	wrong := "000000"
	if code == wrong {
		wrong = "111111"
	}
	if _, err := fx.uc.EmailVerify(context.Background(), "a@example.com", wrong, SessionMeta{}); !errors.Is(err, ErrOTPInvalid) {
		t.Fatalf("want ErrOTPInvalid; got %v", err)
	}
	if len(fx.accounts.accounts) != 0 {
		t.Fatal("no account may be created on a wrong code")
	}
}

func TestEmailVerify_CodeIsSingleUse(t *testing.T) {
	fx := newAuthFixture(t)
	code := fx.emailCode(t, "a@example.com")
	if _, err := fx.uc.EmailVerify(context.Background(), "a@example.com", code, SessionMeta{}); err != nil {
		t.Fatalf("first verify: %v", err)
	}
	if _, err := fx.uc.EmailVerify(context.Background(), "a@example.com", code, SessionMeta{}); !errors.Is(err, ErrOTPInvalid) {
		t.Fatalf("replay: want ErrOTPInvalid; got %v", err)
	}
}

func TestEmailVerify_TooManyAttempts_BurnsCode(t *testing.T) {
	fx := newAuthFixture(t)
	code := fx.emailCode(t, "a@example.com")
	wrong := "000000"
	if code == wrong {
		wrong = "111111"
	}
	for i := 0; i < otpMaxAttempts; i++ {
		_, _ = fx.uc.EmailVerify(context.Background(), "a@example.com", wrong, SessionMeta{})
	}
	if _, err := fx.uc.EmailVerify(context.Background(), "a@example.com", code, SessionMeta{}); !errors.Is(err, ErrOTPInvalid) {
		t.Fatalf("after %d misses the right code must be refused; got %v", otpMaxAttempts, err)
	}
}

func TestEmailVerify_TOTPEnabled_RequiresMFA(t *testing.T) {
	fx := newAuthFixture(t)
	fx.enroll2FA(t, "mfa@example.com")
	code := fx.emailCode(t, "mfa@example.com")

	out, err := fx.uc.EmailVerify(context.Background(), "mfa@example.com", code, SessionMeta{})
	if err != nil {
		t.Fatalf("verify: %v", err)
	}
	if !out.MFARequired || out.MFAToken == "" || out.AccessToken != "" {
		t.Fatalf("want mfa step, no session; got %+v", out)
	}
}

func TestEmailVerify_BannedAccount_Refused(t *testing.T) {
	fx := newAuthFixture(t)
	acct := fx.registerAndVerify(t, "bad@example.com")
	fx.accounts.accounts[acct.ID].IsBanned = true
	code := fx.emailCode(t, "bad@example.com")
	if _, err := fx.uc.EmailVerify(context.Background(), "bad@example.com", code, SessionMeta{}); !errors.Is(err, ErrAccountBanned) {
		t.Fatalf("want ErrAccountBanned; got %v", err)
	}
}
