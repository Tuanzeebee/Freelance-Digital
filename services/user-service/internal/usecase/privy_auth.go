package usecase

// Privy login (ADR-010 §3.2–3.6). Privy authenticates (Google, GitHub, email
// code); its tokens are verified offline once, here, and swapped for a Prova
// session. The Privy DID is the only key that maps to an account: emails from
// Privy are contact snapshots and never select, link or create-by-email (Q1).

import (
	"context"
	"errors"
	"fmt"
	"log"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/email"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/privy"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/repository"
)

// privyEmbeddedChainID: embedded wallets live on Avalanche Fuji (ADR-010 §3.5).
const privyEmbeddedChainID int64 = 43113

// walletTypeEmbedded is account_wallets.wallet_type for a Privy embedded wallet.
const walletTypeEmbedded = "embedded"

// PrivyExchange verifies the Privy access + identity tokens and returns a
// Prova session (or the MFA step), creating the account on the DID's first
// login. Every verification failure is ErrInvalidToken.
func (u *AuthUsecase) PrivyExchange(ctx context.Context, accessToken, identityToken string, meta SessionMeta) (*AuthOutput, error) {
	if u.privy == nil {
		return nil, ErrPrivyNotConfigured
	}
	did, err := u.privy.VerifyAccess(accessToken)
	if err != nil {
		return nil, fmt.Errorf("AuthUsecase.PrivyExchange: access: %w: %w", ErrInvalidToken, err)
	}
	id, err := u.privy.VerifyIdentity(identityToken)
	if err != nil {
		return nil, fmt.Errorf("AuthUsecase.PrivyExchange: identity: %w: %w", ErrInvalidToken, err)
	}
	if id.DID != did {
		return nil, fmt.Errorf("AuthUsecase.PrivyExchange: %w: access and identity subjects differ", ErrInvalidToken)
	}

	acct, err := u.privyAccount(ctx, id, meta)
	if err != nil {
		return nil, fmt.Errorf("AuthUsecase.PrivyExchange: %w", err)
	}

	// Banned/suspended: no Prova session; the web falls back to wallet-only mode (§3.6).
	if err := u.guardAccountLoginable(acct); err != nil {
		return nil, err
	}
	if acct.TOTPEnabled {
		mfaToken, err := u.issueMFAToken(ctx, acct.ID)
		if err != nil {
			return nil, fmt.Errorf("AuthUsecase.PrivyExchange: %w", err)
		}
		u.enqueueAudit(acct.ID, "login.mfa_required", meta, "privy")
		return &AuthOutput{MFARequired: true, MFAToken: mfaToken}, nil
	}
	if err := u.accounts.UpdateLastLogin(ctx, acct.ID, u.now()); err != nil {
		return nil, fmt.Errorf("AuthUsecase.PrivyExchange: %w", err)
	}
	u.emitEvent(ctx, "auth.login.succeeded", map[string]any{
		"account_id": acct.ID, "method": "privy", "ip": meta.IP, "at": u.now(),
	})
	u.enqueueAudit(acct.ID, "login.success", meta, "privy")
	return u.issueSession(ctx, acct, []string{"privy"}, meta)
}

// privyAccount resolves the DID to its account, creating it on first login.
// A known DID is synced (methods snapshot, embedded wallet) on every login.
func (u *AuthUsecase) privyAccount(ctx context.Context, id *privy.Identity, meta SessionMeta) (*entity.Account, error) {
	prev, err := u.privyRepo.GetByDID(ctx, id.DID)
	if errors.Is(err, repository.ErrNotFound) {
		acct, regErr := u.registerPrivyAccount(ctx, id, meta)
		if regErr == nil {
			u.enqueueAudit(acct.ID, "privy.registered", meta, "")
			return acct, nil
		}
		if !errors.Is(regErr, repository.ErrDuplicate) {
			return nil, regErr
		}
		// Another tab finished this DID's first login between our read and
		// insert; our transaction rolled back, so log into theirs.
		prev, err = u.privyRepo.GetByDID(ctx, id.DID)
	}
	if err != nil {
		return nil, fmt.Errorf("privyAccount: %w", err)
	}
	acct, err := u.accounts.GetByID(ctx, prev.AccountID)
	if err != nil {
		return nil, fmt.Errorf("privyAccount: %w", err)
	}
	if err := u.syncPrivyIdentity(ctx, acct, prev, id, meta); err != nil {
		return nil, fmt.Errorf("privyAccount: %w", err)
	}
	return acct, nil
}

// PrivySync refreshes the linked-methods snapshot (and embedded wallet) after
// the user linked or unlinked a method in Privy (ADR-010 §3.3). The identity
// token must belong to the calling account's DID.
func (u *AuthUsecase) PrivySync(ctx context.Context, accountID uuid.UUID, identityToken string, meta SessionMeta) ([]entity.LinkedMethod, error) {
	if u.privy == nil {
		return nil, ErrPrivyNotConfigured
	}
	id, err := u.privy.VerifyIdentity(identityToken)
	if err != nil {
		return nil, fmt.Errorf("AuthUsecase.PrivySync: %w: %w", ErrInvalidToken, err)
	}
	prev, err := u.privyRepo.GetByAccount(ctx, accountID)
	if errors.Is(err, repository.ErrNotFound) {
		return nil, ErrPrivyIdentityMismatch
	}
	if err != nil {
		return nil, fmt.Errorf("AuthUsecase.PrivySync: %w", err)
	}
	if prev.DID != id.DID {
		return nil, ErrPrivyIdentityMismatch
	}
	acct, err := u.accounts.GetByID(ctx, accountID)
	if err != nil {
		return nil, fmt.Errorf("AuthUsecase.PrivySync: %w", err)
	}
	if err := u.syncPrivyIdentity(ctx, acct, prev, id, meta); err != nil {
		return nil, fmt.Errorf("AuthUsecase.PrivySync: %w", err)
	}
	return id.Methods, nil
}

// registerPrivyAccount creates, in one transaction, the active account, its
// profile, the default role, the privy_identities row, the embedded wallet (if
// any and not owned by another account) and the outbox events. A DID that
// another request inserted first surfaces as repository.ErrDuplicate.
func (u *AuthUsecase) registerPrivyAccount(ctx context.Context, id *privy.Identity, meta SessionMeta) (*entity.Account, error) {
	accountID, err := uuid.NewV7()
	if err != nil {
		return nil, fmt.Errorf("registerPrivyAccount: id: %w", err)
	}
	wallet, owner, err := u.freeEmbeddedWallet(ctx, id.EmbeddedWallet)
	if err != nil {
		return nil, fmt.Errorf("registerPrivyAccount: %w", err)
	}
	now := u.now()
	// Email stays empty: accounts.email is UNIQUE and two Privy users may
	// share an address (ADR-010 §3.2). The contact email lives in privy_identities.
	acct := &entity.Account{
		ID:            accountID,
		DisplayName:   truncateDisplayName(id.DisplayName),
		PrimaryWallet: wallet,
		Status:        entity.StatusActive,
		TokenVersion:  1,
	}
	err = u.tx.WithinTx(ctx, func(r repository.Repos) error {
		if err := r.Accounts.Create(ctx, acct); err != nil {
			return fmt.Errorf("create account: %w", err)
		}
		profile := bootstrapProfile(acct)
		profile.EmailVerified = id.ContactEmail != "" // Privy only reports verified emails
		if err := r.Profiles.Create(ctx, profile); err != nil {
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
		if err := r.Privy.Insert(ctx, &entity.PrivyIdentity{
			AccountID: acct.ID, DID: id.DID, ContactEmail: id.ContactEmail, LinkedMethods: id.Methods, SyncedAt: now,
		}); err != nil {
			return fmt.Errorf("insert privy identity: %w", err)
		}
		if err := r.Outbox.Insert(ctx, "auth.account.registered", map[string]any{
			"account_id": acct.ID, "email": nil, "role": u.defaultRole, "at": now,
		}); err != nil {
			return err
		}
		if wallet == "" {
			return nil
		}
		return createEmbeddedWallet(ctx, r, acct.ID, wallet, true, now)
	})
	if err != nil {
		return nil, fmt.Errorf("registerPrivyAccount: %w", err)
	}
	if owner != uuid.Nil {
		u.auditWalletConflict(acct.ID, id.EmbeddedWallet, owner, meta)
	}
	return acct, nil
}

// syncPrivyIdentity brings a known DID's snapshot up to date: a changed
// methods list is stored, audited and mailed to the contact address(es); a
// new embedded wallet is attached. Mail failures never fail the login.
func (u *AuthUsecase) syncPrivyIdentity(ctx context.Context, acct *entity.Account, prev *entity.PrivyIdentity, id *privy.Identity, meta SessionMeta) error {
	if !slices.Equal(prev.LinkedMethods, id.Methods) {
		if err := u.privyRepo.UpdateSnapshot(ctx, acct.ID, id.ContactEmail, id.Methods, u.now()); err != nil {
			return fmt.Errorf("syncPrivyIdentity: %w", err)
		}
		u.enqueueAudit(acct.ID, "privy.methods_changed", meta, methodTypes(prev.LinkedMethods)+" -> "+methodTypes(id.Methods))
		u.notifyPrivyMethodsChanged(ctx, acct.ID, []string{prev.ContactEmail, id.ContactEmail}, id.Methods, meta)
	}
	if id.EmbeddedWallet == "" {
		return nil
	}
	existing, err := u.wallets.GetByAddress(ctx, id.EmbeddedWallet)
	switch {
	case err == nil && existing.AccountID == acct.ID:
		return nil // already attached
	case err == nil:
		u.auditWalletConflict(acct.ID, id.EmbeddedWallet, existing.AccountID, meta)
		return nil
	case !errors.Is(err, repository.ErrNotFound):
		return fmt.Errorf("syncPrivyIdentity: wallet: %w", err)
	}
	count, err := u.wallets.CountByAccount(ctx, acct.ID)
	if err != nil {
		return fmt.Errorf("syncPrivyIdentity: %w", err)
	}
	primary := count == 0
	err = u.tx.WithinTx(ctx, func(r repository.Repos) error {
		if err := createEmbeddedWallet(ctx, r, acct.ID, id.EmbeddedWallet, primary, u.now()); err != nil {
			return err
		}
		if primary {
			return r.Accounts.SetPrimaryWallet(ctx, acct.ID, id.EmbeddedWallet)
		}
		return nil
	})
	if errors.Is(err, repository.ErrDuplicate) {
		return nil // a concurrent login attached it first; the next sync re-checks the owner
	}
	if err != nil {
		return fmt.Errorf("syncPrivyIdentity: attach wallet: %w", err)
	}
	if primary {
		acct.PrimaryWallet = id.EmbeddedWallet
	}
	u.enqueueAudit(acct.ID, "wallet.linked", meta, "embedded "+id.EmbeddedWallet)
	return nil
}

// freeEmbeddedWallet returns addr if no account owns it yet; otherwise "" and
// the owner, whose wallet must not be taken over.
func (u *AuthUsecase) freeEmbeddedWallet(ctx context.Context, addr string) (string, uuid.UUID, error) {
	if addr == "" {
		return "", uuid.Nil, nil
	}
	w, err := u.wallets.GetByAddress(ctx, addr)
	switch {
	case err == nil:
		return "", w.AccountID, nil
	case errors.Is(err, repository.ErrNotFound):
		return addr, uuid.Nil, nil
	default:
		return "", uuid.Nil, fmt.Errorf("freeEmbeddedWallet: %w", err)
	}
}

// createEmbeddedWallet inserts the wallet row and its auth.wallet.linked event.
func createEmbeddedWallet(ctx context.Context, r repository.Repos, accountID uuid.UUID, addr string, primary bool, now time.Time) error {
	if err := r.Wallets.Create(ctx, &entity.AccountWallet{
		AccountID:     accountID,
		WalletAddress: addr,
		WalletType:    walletTypeEmbedded,
		ChainID:       privyEmbeddedChainID,
		IsPrimary:     primary,
		VerifiedAt:    &now,
	}); err != nil {
		return fmt.Errorf("create embedded wallet: %w", err)
	}
	return r.Outbox.Insert(ctx, "auth.wallet.linked", map[string]any{
		"account_id": accountID, "address": addr, "chain_id": privyEmbeddedChainID, "is_primary": primary, "at": now,
	})
}

func (u *AuthUsecase) auditWalletConflict(accountID uuid.UUID, addr string, owner uuid.UUID, meta SessionMeta) {
	u.enqueueAudit(accountID, "privy.wallet_conflict", meta, "embedded "+addr+" already linked to account "+owner.String())
}

// notifyPrivyMethodsChanged mails each distinct non-empty address — the old
// contact too, so a removed address still hears about it. Best effort.
func (u *AuthUsecase) notifyPrivyMethodsChanged(ctx context.Context, accountID uuid.UUID, to []string, methods []entity.LinkedMethod, meta SessionMeta) {
	current := methodTypes(methods)
	subject := email.T(ctx, "Phương thức đăng nhập Prova đã thay đổi", "Your Prova sign-in methods changed")
	body := email.T(ctx,
		"Các phương thức đăng nhập tài khoản Prova của bạn vừa thay đổi. Hiện tại: "+current+
			".\nNếu không phải bạn, hãy đăng nhập, gỡ phương thức lạ và liên hệ hỗ trợ ngay.",
		"The sign-in methods on your Prova account just changed. Current: "+current+
			".\nIf this was not you, sign in, remove the unknown method and contact support right away.")
	for i, addr := range to {
		if addr == "" || slices.Contains(to[:i], addr) {
			continue
		}
		if err := u.mail.Send(ctx, addr, subject, body); err != nil {
			// The SMTP error may echo the address, so it goes to the log only.
			log.Printf("auth: privy methods notice failed for %s: %v", accountID, err)
			u.enqueueAudit(accountID, "privy.notice_failed", meta, "")
		}
	}
}

// methodTypes lists method types only — labels hold emails, kept out of audits.
func methodTypes(ms []entity.LinkedMethod) string {
	if len(ms) == 0 {
		return "none"
	}
	types := make([]string, len(ms))
	for i, m := range ms {
		types[i] = m.Type
	}
	return strings.Join(types, ", ")
}

// truncateDisplayName caps a provider name to maxDisplayName bytes (the
// profile validator's limit) without splitting a UTF-8 rune.
func truncateDisplayName(s string) string {
	if len(s) <= maxDisplayName {
		return s
	}
	return strings.ToValidUTF8(s[:maxDisplayName], "")
}
