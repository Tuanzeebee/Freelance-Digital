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

// AccountDeletionUsecase handles a user's request to delete their account.
type AccountDeletionUsecase struct {
	tx       repository.Tx
	accounts repository.AccountRepository
	rbac     repository.RBACRepository
	codes    CodeStore
	now      func() time.Time
}

// NewAccountDeletionUsecase constructs an AccountDeletionUsecase.
func NewAccountDeletionUsecase(tx repository.Tx, accounts repository.AccountRepository, rbac repository.RBACRepository, codes CodeStore, now func() time.Time) *AccountDeletionUsecase {
	return &AccountDeletionUsecase{tx: tx, accounts: accounts, rbac: rbac, codes: codes, now: now}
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
			return err
		}
		if err := r.Refresh.RevokeAllForAccount(ctx, accountID); err != nil {
			return err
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
