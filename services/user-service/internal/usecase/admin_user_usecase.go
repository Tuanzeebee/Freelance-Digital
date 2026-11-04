package usecase

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/repository"
)

var (
	ErrCannotBanSelf    = errors.New("an admin cannot ban their own account")
	ErrProtectedAccount = errors.New("Gỡ role staff trước khi khoá")
	ErrInvalidBan       = errors.New("invalid ban")
)

// userRoles are the only roles a bannable account may hold (ADR-036 D11):
// a whitelist, so a staff role added later is protected without a change here.
// Banning staff means removing the role through /admin/rbac first.
var userRoles = map[string]bool{"GUEST": true, "CLIENT": true, "FREELANCER": true, "BOTH": true}

type accountRoleLister interface {
	AccountRoles(ctx context.Context, accountID uuid.UUID) ([]entity.Role, error)
}

// AdminUserUsecase bans and unbans accounts from Prova Admin.
type AdminUserUsecase struct {
	accounts repository.AccountRepository
	roles    accountRoleLister
	tx       repository.Tx
	audit    AuditSink
	now      func() time.Time
}

func NewAdminUserUsecase(accounts repository.AccountRepository, roles accountRoleLister, tx repository.Tx, audit AuditSink, now func() time.Time) *AdminUserUsecase {
	return &AdminUserUsecase{accounts: accounts, roles: roles, tx: tx, audit: audit, now: now}
}

func (u *AdminUserUsecase) target(ctx context.Context, id uuid.UUID) error {
	if _, err := u.accounts.GetByID(ctx, id); errors.Is(err, repository.ErrNotFound) {
		return ErrAccountNotFound
	} else if err != nil {
		return fmt.Errorf("AdminUserUsecase.target: %w", err)
	}
	return nil
}

// Ban sets the ban and revokes every refresh token in one transaction, so no
// new access token is minted; one already issued lives out its 15 minutes.
// Banning again replaces the reason and the end.
func (u *AdminUserUsecase) Ban(ctx context.Context, actor, target uuid.UUID, reason string, until *time.Time) error {
	reason = strings.TrimSpace(reason)
	if n := len([]rune(reason)); n < 1 || n > 500 {
		return fmt.Errorf("%w: reason must be 1..500 characters", ErrInvalidBan)
	}
	if until != nil && !until.After(u.now()) {
		return fmt.Errorf("%w: until must be in the future", ErrInvalidBan)
	}
	if actor == target {
		return ErrCannotBanSelf
	}
	if err := u.target(ctx, target); err != nil {
		return err
	}
	roles, err := u.roles.AccountRoles(ctx, target)
	if err != nil {
		return fmt.Errorf("AdminUserUsecase.Ban: roles: %w", err)
	}
	for _, r := range roles {
		if !userRoles[r.Code] {
			return ErrProtectedAccount
		}
	}
	err = u.tx.WithinTx(ctx, func(r repository.Repos) error {
		if err := r.Accounts.SetBanned(ctx, target, true, reason, until); err != nil {
			return err
		}
		return r.Refresh.RevokeAllForAccount(ctx, target)
	})
	if err != nil {
		return fmt.Errorf("AdminUserUsecase.Ban: %w", err)
	}
	u.enqueue(actor, target, "account.banned", reason)
	return nil
}

// Unban clears the ban; idempotent.
func (u *AdminUserUsecase) Unban(ctx context.Context, actor, target uuid.UUID) error {
	if err := u.target(ctx, target); err != nil {
		return err
	}
	if err := u.accounts.SetBanned(ctx, target, false, "", nil); err != nil {
		return fmt.Errorf("AdminUserUsecase.Unban: %w", err)
	}
	u.enqueue(actor, target, "account.unbanned", "")
	return nil
}

func (u *AdminUserUsecase) enqueue(actor, target uuid.UUID, action, detail string) {
	if u.audit == nil {
		return
	}
	a := actor
	u.audit.Enqueue(entity.AuditLog{
		AccountID:    &a,
		Action:       action,
		ResourceType: "account",
		ResourceID:   target.String(),
		Metadata:     metadataJSON(detail),
	})
}
