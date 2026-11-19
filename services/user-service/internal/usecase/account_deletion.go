package usecase

import (
	"context"
	"errors"
	"fmt"
	"log"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/privy"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/repository"
)

// DeletionGrace is how long an account waits before its personal data is erased (ADR-055).
const DeletionGrace = 30 * 24 * time.Hour

var (
	// ErrDeletionEmailMismatch: the typed email is not the account's.
	ErrDeletionEmailMismatch = errors.New("deletion email mismatch")
	// ErrDeletionStaffAccount: staff lose their roles first, so cases keep an owner.
	ErrDeletionStaffAccount = errors.New("staff account cannot be deleted")
)

var staffRoles = []string{"MODERATOR", "ADMIN", "SUPER_ADMIN"}

const (
	purgeEvery = time.Hour
	purgeBatch = 50
)

// PrivyUserDeleter removes a user from Privy.
type PrivyUserDeleter interface {
	DeleteUser(ctx context.Context, did string) error
}

// ObjectDeleter removes a stored file; a missing file is not an error.
type ObjectDeleter interface {
	Delete(ctx context.Context, key string) error
}

// AccountPurgeDeps is what erasing data needs. Client is nil without PRIVY_APP_SECRET.
type AccountPurgeDeps struct {
	Purge  repository.AccountPurgeRepository
	Privy  repository.PrivyRepository
	Client PrivyUserDeleter
	Store  ObjectDeleter
}

// AccountDeletionUsecase handles a user's request to delete their account and the later purge.
type AccountDeletionUsecase struct {
	tx       repository.Tx
	accounts repository.AccountRepository
	rbac     repository.RBACRepository
	codes    CodeStore
	now      func() time.Time
	purge    AccountPurgeDeps
}

// NewAccountDeletionUsecase constructs an AccountDeletionUsecase.
func NewAccountDeletionUsecase(tx repository.Tx, accounts repository.AccountRepository, rbac repository.RBACRepository, codes CodeStore, now func() time.Time) *AccountDeletionUsecase {
	return &AccountDeletionUsecase{tx: tx, accounts: accounts, rbac: rbac, codes: codes, now: now}
}

// WithPurge enables RunSweep and PurgeDue.
func (u *AccountDeletionUsecase) WithPurge(d AccountPurgeDeps) *AccountDeletionUsecase {
	u.purge = d
	return u
}

// Request locks the account, ends its sessions and schedules the purge. Repeating it keeps the
// first purge date and publishes nothing new.
func (u *AccountDeletionUsecase) Request(ctx context.Context, accountID uuid.UUID, email, jti string, accessExpiresAt time.Time) (time.Time, error) {
	acct, err := u.accounts.GetByID(ctx, accountID)
	if errors.Is(err, repository.ErrNotFound) {
		return time.Time{}, ErrAccountNotFound
	}
	if err != nil {
		return time.Time{}, fmt.Errorf("usecase.RequestDeletion: account: %w", err)
	}
	// Wallet-only accounts have no email; they confirm with their username.
	expected := acct.Email
	if expected == "" {
		expected = acct.Username
	}
	if expected == "" || !strings.EqualFold(strings.TrimSpace(email), expected) {
		return time.Time{}, ErrDeletionEmailMismatch
	}
	roles, err := u.rbac.AccountRoles(ctx, accountID)
	if err != nil {
		return time.Time{}, fmt.Errorf("usecase.RequestDeletion: roles: %w", err)
	}
	for _, role := range roles {
		if slices.Contains(staffRoles, role.Code) {
			return time.Time{}, ErrDeletionStaffAccount
		}
	}

	now := u.now().UTC()
	var purgeAt time.Time
	err = u.tx.WithinTx(ctx, func(r repository.Repos) error {
		var first bool
		var err error
		purgeAt, first, err = r.Accounts.RequestDeletion(ctx, accountID, now, now.Add(DeletionGrace))
		if err != nil {
			return fmt.Errorf("request deletion: %w", err)
		}
		if err := r.Refresh.RevokeAllForAccount(ctx, accountID); err != nil {
			return fmt.Errorf("revoke sessions: %w", err)
		}
		if !first {
			return nil
		}
		return r.Outbox.Insert(ctx, "auth.account.deletion_requested", map[string]any{
			"account_id": accountID, "purge_at": purgeAt,
		})
	})
	if err != nil {
		return time.Time{}, fmt.Errorf("usecase.RequestDeletion: %w", err)
	}
	// The request is already saved, and this token expires within minutes anyway.
	if err := denylistToken(ctx, u.codes, now, jti, accessExpiresAt); err != nil {
		log.Printf("usecase.RequestDeletion: %v", err)
	}
	return purgeAt, nil
}

// RunSweep erases due accounts until ctx ends.
func (u *AccountDeletionUsecase) RunSweep(ctx context.Context) {
	ticker := time.NewTicker(purgeEvery)
	defer ticker.Stop()
	for {
		if err := u.PurgeDue(ctx); err != nil {
			log.Printf("account purge: %v", err)
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

// PurgeDue erases every account past its date. One failure does not stop the others; each is
// retried by the next sweep, and every step is safe to repeat.
func (u *AccountDeletionUsecase) PurgeDue(ctx context.Context) error {
	ids, err := u.purge.Purge.DuePurges(ctx, u.now().UTC(), purgeBatch)
	if err != nil {
		return fmt.Errorf("usecase.PurgeDue: %w", err)
	}
	var failed []error
	waiting := 0
	for _, id := range ids {
		switch err := u.purgeAccount(ctx, id); {
		case errors.Is(err, errPrivySecretMissing):
			waiting++
		case err != nil:
			failed = append(failed, err)
		}
	}
	if waiting > 0 {
		log.Printf("account purge: %d account(s) wait for PRIVY_APP_SECRET", waiting)
	}
	if err := errors.Join(failed...); err != nil {
		return fmt.Errorf("usecase.PurgeDue: %w", err)
	}
	return nil
}

var errPrivySecretMissing = errors.New("privy secret missing")

// purgeAccount clears outside systems first, so a failure leaves the account pending and whole.
func (u *AccountDeletionUsecase) purgeAccount(ctx context.Context, id uuid.UUID) error {
	identity, err := u.purge.Privy.GetByAccount(ctx, id)
	switch {
	case errors.Is(err, repository.ErrNotFound):
	case err != nil:
		return fmt.Errorf("privy identity: %w", err)
	case u.purge.Client == nil:
		return errPrivySecretMissing
	default:
		if err := u.purge.Client.DeleteUser(ctx, identity.DID); err != nil && !errors.Is(err, privy.ErrUserNotFound) {
			return fmt.Errorf("privy user: %w", err)
		}
	}
	keys, err := u.purge.Purge.KYCImageKeys(ctx, id)
	if err != nil {
		return fmt.Errorf("kyc image keys: %w", err)
	}
	for _, key := range keys {
		if err := u.purge.Store.Delete(ctx, key); err != nil {
			return fmt.Errorf("kyc image: %w", err)
		}
	}
	return u.tx.WithinTx(ctx, func(r repository.Repos) error {
		done, err := r.Purge.Purge(ctx, id, u.now().UTC())
		if err != nil {
			return fmt.Errorf("purge account: %w", err)
		}
		if !done {
			return nil
		}
		return r.Outbox.Insert(ctx, "auth.account.deleted", map[string]any{"account_id": id})
	})
}
