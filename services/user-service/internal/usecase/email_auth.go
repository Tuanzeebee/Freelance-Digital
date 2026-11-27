package usecase

// Passwordless email login (ADR-005): POST /auth/email/start mails a 6-digit
// code, POST /auth/email/verify redeems it. There is no separate signup — a
// correct code for an unknown email creates an active account, since the code
// itself proves ownership of the mailbox. The codes are keyed by the email
// hash because the account may not exist yet.

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	"errors"
	"fmt"
	"math/big"
	"strings"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/email"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/repository"
)

func emailCodeKey(emailAddr string) string { return "auth:emailcode:" + hashCode(emailAddr) }
func emailAttemptsKey(emailAddr string) string {
	return "auth:emailcode:attempts:" + hashCode(emailAddr)
}

// EmailStart mails a login code. It never reveals whether the email belongs
// to an account (§6.2); rate limits live at the handler.
func (u *AuthUsecase) EmailStart(ctx context.Context, emailAddr string) error {
	emailAddr = strings.ToLower(strings.TrimSpace(emailAddr))
	n, err := rand.Int(rand.Reader, big.NewInt(1_000_000))
	if err != nil {
		return fmt.Errorf("AuthUsecase.EmailStart: %w", err)
	}
	code := fmt.Sprintf("%06d", n.Int64())
	if err := u.codes.Set(ctx, emailCodeKey(emailAddr), hashCode(code), otpTTL); err != nil {
		return fmt.Errorf("AuthUsecase.EmailStart: store: %w", err)
	}
	if err := u.codes.Del(ctx, emailAttemptsKey(emailAddr)); err != nil {
		return fmt.Errorf("AuthUsecase.EmailStart: reset attempts: %w", err)
	}
	if err := u.mail.Send(ctx, emailAddr, email.T(ctx, "Mã đăng nhập Prova", "Your Prova sign-in code"),
		email.T(ctx,
			"Mã đăng nhập của bạn là: "+code+"\nMã hết hạn sau 10 phút. Nếu không phải bạn, hãy bỏ qua email này.",
			"Your sign-in code is: "+code+"\nIt expires in 10 minutes. If this was not you, ignore this email.")); err != nil {
		return fmt.Errorf("AuthUsecase.EmailStart: mail: %w", err)
	}
	return nil
}

// EmailVerify redeems the code (max 5 attempts, then it is burned) and logs
// the owner in, creating the account on first use. A pending_verification
// account left over from the password signup flow is activated. Accounts with
// TOTP still get the mfa_token step.
func (u *AuthUsecase) EmailVerify(ctx context.Context, emailAddr, code string, meta SessionMeta) (*AuthOutput, error) {
	emailAddr = strings.ToLower(strings.TrimSpace(emailAddr))

	attempts, err := u.codes.Incr(ctx, emailAttemptsKey(emailAddr), otpTTL)
	if err != nil {
		return nil, fmt.Errorf("AuthUsecase.EmailVerify: attempts: %w", err)
	}
	if attempts > otpMaxAttempts {
		if err := u.codes.Del(ctx, emailCodeKey(emailAddr)); err != nil {
			return nil, fmt.Errorf("AuthUsecase.EmailVerify: invalidate: %w", err)
		}
		return nil, ErrOTPInvalid
	}
	stored, err := u.codes.Get(ctx, emailCodeKey(emailAddr))
	if err != nil {
		return nil, fmt.Errorf("AuthUsecase.EmailVerify: load: %w", err)
	}
	if stored == "" || subtle.ConstantTimeCompare([]byte(stored), []byte(hashCode(code))) != 1 {
		return nil, ErrOTPInvalid
	}
	if err := u.codes.Del(ctx, emailCodeKey(emailAddr)); err != nil {
		return nil, fmt.Errorf("AuthUsecase.EmailVerify: cleanup: %w", err)
	}
	_ = u.codes.Del(ctx, emailAttemptsKey(emailAddr))

	acct, err := u.accounts.GetByEmail(ctx, emailAddr)
	switch {
	case errors.Is(err, repository.ErrNotFound):
		acct, err = u.registerVerifiedAccount(ctx, emailAddr, "", nil)
		if err != nil {
			return nil, fmt.Errorf("AuthUsecase.EmailVerify: %w", err)
		}
		u.enqueueAudit(acct.ID, "email.registered", meta, "")
	case err != nil:
		return nil, fmt.Errorf("AuthUsecase.EmailVerify: %w", err)
	case acct.Status == entity.StatusPendingVerification:
		if err := u.activateEmail(ctx, acct); err != nil {
			return nil, fmt.Errorf("AuthUsecase.EmailVerify: %w", err)
		}
	}

	if err := u.guardAccountLoginable(acct); err != nil {
		return nil, err
	}
	if acct.TOTPEnabled {
		mfaToken, err := u.issueMFAToken(ctx, acct.ID)
		if err != nil {
			return nil, fmt.Errorf("AuthUsecase.EmailVerify: %w", err)
		}
		u.enqueueAudit(acct.ID, "login.mfa_required", meta, "email code")
		return &AuthOutput{MFARequired: true, MFAToken: mfaToken}, nil
	}
	if err := u.accounts.UpdateLastLogin(ctx, acct.ID, u.now()); err != nil {
		return nil, fmt.Errorf("AuthUsecase.EmailVerify: %w", err)
	}
	u.emitEvent(ctx, "auth.login.succeeded", map[string]any{
		"account_id": acct.ID, "method": "email_code", "ip": meta.IP, "at": u.now(),
	})
	u.enqueueAudit(acct.ID, "login.success", meta, "email code")
	return u.issueSession(ctx, acct, []string{"otp"}, meta)
}

// activateEmail flips a pending_verification account to active — the same
// writes VerifyEmail does, in one transaction. The password and any sessions were set by
// whoever registered the address before its owner proved the mailbox, so both are dropped:
// otherwise an attacker who pre-registered the victim's email keeps a working password
// (account pre-hijacking). The owner signs in by email code or sets a password later.
func (u *AuthUsecase) activateEmail(ctx context.Context, acct *entity.Account) error {
	now := u.now()
	err := u.tx.WithinTx(ctx, func(r repository.Repos) error {
		if err := r.Accounts.MarkEmailVerified(ctx, acct.ID, now); err != nil {
			return err
		}
		if err := r.Accounts.UpdatePasswordHash(ctx, acct.ID, ""); err != nil {
			return err
		}
		if err := r.Refresh.RevokeAllForAccount(ctx, acct.ID); err != nil {
			return err
		}
		if err := r.Profiles.SetEmailVerified(ctx, acct.ID, true); err != nil {
			return err
		}
		return r.Outbox.Insert(ctx, "auth.account.verified", map[string]any{"account_id": acct.ID, "at": now})
	})
	if err != nil {
		return fmt.Errorf("activateEmail: %w", err)
	}
	acct.Status = entity.StatusActive
	acct.EmailVerifiedAt = &now
	acct.PasswordHash = ""
	return nil
}

// registerVerifiedAccount creates an active account for an email whose
// ownership was already proven (email code, or a provider-verified OAuth
// email): default role, profile, optional OAuth identity and the outbox event
// in one transaction.
func (u *AuthUsecase) registerVerifiedAccount(ctx context.Context, emailAddr, displayName string, identity *entity.OAuthIdentity) (*entity.Account, error) {
	id, err := uuid.NewV7()
	if err != nil {
		return nil, fmt.Errorf("registerVerifiedAccount: id: %w", err)
	}
	now := u.now()
	acct := &entity.Account{
		ID:              id,
		Email:           emailAddr,
		DisplayName:     displayName,
		Status:          entity.StatusActive,
		EmailVerifiedAt: &now,
		TokenVersion:    1,
	}
	err = u.tx.WithinTx(ctx, func(r repository.Repos) error {
		if err := r.Accounts.Create(ctx, acct); err != nil {
			return fmt.Errorf("create account: %w", err)
		}
		if err := r.Profiles.Create(ctx, bootstrapProfile(acct)); err != nil {
			return fmt.Errorf("create profile: %w", err)
		}
		if u.defaultRole != "" {
			role, err := r.RBAC.GetRoleByCode(ctx, u.defaultRole)
			if err == nil && role != nil {
				if err := r.RBAC.AssignRole(ctx, acct.ID, role.ID, nil); err != nil {
					return fmt.Errorf("assign default role: %w", err)
				}
			}
		}
		if identity != nil {
			identity.AccountID = acct.ID
			if err := r.OAuth.Insert(ctx, identity); err != nil {
				return fmt.Errorf("insert identity: %w", err)
			}
		}
		return r.Outbox.Insert(ctx, "auth.account.registered", map[string]any{
			"account_id": acct.ID, "email": acct.Email, "role": u.defaultRole, "at": now,
		})
	})
	if err != nil {
		return nil, fmt.Errorf("registerVerifiedAccount: %w", err)
	}
	return acct, nil
}
