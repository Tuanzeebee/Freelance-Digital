package usecase

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/repository"
)

// Plan limits (ADR-048 §7, D12): a seller lists at most project_limit assets. Only listing one
// more is refused; listings already over the limit (a downgrade, an expired plan) stay on sale and
// can still be bought.
const TopicEntitlementChanged = "billing.entitlement.changed"

// ErrProjectLimit: listing one more asset would go over the plan limit.
var ErrProjectLimit = errors.New("project limit reached")

// LimitError carries the numbers the web shows with ErrProjectLimit.
type LimitError struct{ Active, Limit int }

func (e *LimitError) Error() string { return ErrProjectLimit.Error() }
func (e *LimitError) Unwrap() error { return ErrProjectLimit }

// LimitUsecase keeps the plan-limit projection and checks listings against it.
type LimitUsecase struct{ limits repository.LimitRepository }

// NewLimitUsecase returns a LimitUsecase.
func NewLimitUsecase(limits repository.LimitRepository) *LimitUsecase {
	return &LimitUsecase{limits: limits}
}

// OnEntitlement applies billing.entitlement.changed; older versions than the stored one are ignored.
func (u *LimitUsecase) OnEntitlement(ctx context.Context, body []byte) error {
	var e struct {
		AccountID    uuid.UUID `json:"account_id"`
		Plan         string    `json:"plan"`
		ProjectLimit *int      `json:"project_limit"`
		Version      int64     `json:"version"`
	}
	if err := json.Unmarshal(body, &e); err != nil || e.AccountID == uuid.Nil || e.Plan == "" || e.Version <= 0 ||
		(e.ProjectLimit != nil && *e.ProjectLimit <= 0) {
		return nil // unusable: acknowledged and dropped, a retry cannot fix it
	}
	if err := u.limits.UpsertLimit(ctx, entity.PlanLimit{AccountID: e.AccountID, Plan: e.Plan,
		ProjectLimit: e.ProjectLimit, Version: e.Version}); err != nil {
		return fmt.Errorf("LimitUsecase.OnEntitlement: %w", err)
	}
	return nil
}

// List puts a on sale only within the limit. The owner's limit row is locked, so two listings
// racing for the last slot cannot both win.
func (u *LimitUsecase) List(ctx context.Context, a *entity.Asset, listed repository.OutboxEvent) error {
	err := u.limits.InLimitTx(ctx, func(tx repository.LimitTx) error {
		l, err := tx.LockLimit(ctx, a.OwnerID)
		if err != nil {
			return err
		}
		active, err := tx.CountListed(ctx, a.OwnerID)
		if err != nil {
			return err
		}
		if l.ProjectLimit != nil && active >= *l.ProjectLimit {
			return &LimitError{Active: active, Limit: *l.ProjectLimit}
		}
		if err := tx.ListAsset(ctx, a.ID, a.OwnerID, a.SaleStatus); err != nil {
			return err
		}
		return tx.Enqueue(ctx, listed)
	})
	if err != nil {
		return fmt.Errorf("LimitUsecase.List: %w", err)
	}
	return nil
}

// LimitStatus is GET /me/assets/limit: listed assets and the plan limit (nil = unlimited).
type LimitStatus struct {
	Active int  `json:"active"`
	Limit  *int `json:"limit"`
}

// Status reports the owner's usage.
func (u *LimitUsecase) Status(ctx context.Context, owner uuid.UUID) (*LimitStatus, error) {
	st := &LimitStatus{}
	err := u.limits.InLimitTx(ctx, func(tx repository.LimitTx) error {
		l, err := tx.LockLimit(ctx, owner)
		if err != nil {
			return err
		}
		st.Limit = l.ProjectLimit
		st.Active, err = tx.CountListed(ctx, owner)
		return err
	})
	if err != nil {
		return nil, fmt.Errorf("LimitUsecase.Status: %w", err)
	}
	return st, nil
}
