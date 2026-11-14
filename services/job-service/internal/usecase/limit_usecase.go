package usecase

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/repository"
)

// Plan limits for open jobs (ADR-048 §7, D12): a client keeps at most project_limit jobs open.
// Only publishing or reopening one more is refused; jobs already open over the limit (a
// downgrade, an expired plan) stay open and freelancers can still apply.
const TopicEntitlementChanged = "billing.entitlement.changed"

// ErrProjectLimit: one more open job would go over the plan limit.
var ErrProjectLimit = errors.New("project limit reached")

// LimitError carries the numbers the web shows with ErrProjectLimit.
type LimitError struct{ Active, Limit int }

func (e *LimitError) Error() string { return ErrProjectLimit.Error() }
func (e *LimitError) Unwrap() error { return ErrProjectLimit }

// LimitUsecase keeps the plan-limit projection and checks publishing against it.
type LimitUsecase struct{ store *repository.Store }

// NewLimitUsecase returns a LimitUsecase.
func NewLimitUsecase(store *repository.Store) *LimitUsecase { return &LimitUsecase{store: store} }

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
		return nil // unusable: acknowledged and dropped
	}
	if err := u.store.UpsertPlanLimit(ctx, entity.PlanLimit{AccountID: e.AccountID, Plan: e.Plan,
		ProjectLimit: e.ProjectLimit, Version: e.Version}); err != nil {
		return fmt.Errorf("LimitUsecase.OnEntitlement: %w", err)
	}
	return nil
}

// checkSlot locks the client's limit row and refuses one more open job past the limit. Called
// inside Publish and Reopen, so two of them racing for the last slot serialize. Nil = no limit.
func (u *LimitUsecase) checkSlot(ctx context.Context, tx *repository.Tx, client uuid.UUID) error {
	if u == nil {
		return nil
	}
	l, err := tx.LockPlanLimit(ctx, client)
	if err != nil || l.ProjectLimit == nil {
		return err
	}
	active, err := tx.CountOpenJobs(ctx, client)
	if err != nil {
		return err
	}
	if active >= *l.ProjectLimit {
		return &LimitError{Active: active, Limit: *l.ProjectLimit}
	}
	return nil
}

// LimitStatus is GET /me/jobs/limit: open jobs and the plan limit (nil = unlimited).
type LimitStatus struct {
	Active int  `json:"active"`
	Limit  *int `json:"limit"`
}

// Status reports the client's usage.
func (u *LimitUsecase) Status(ctx context.Context, client uuid.UUID) (*LimitStatus, error) {
	st := &LimitStatus{}
	err := u.store.InTx(ctx, func(tx *repository.Tx) error {
		l, err := tx.LockPlanLimit(ctx, client)
		if err != nil {
			return err
		}
		st.Limit = l.ProjectLimit
		st.Active, err = tx.CountOpenJobs(ctx, client)
		return err
	})
	if err != nil {
		return nil, fmt.Errorf("LimitUsecase.Status: %w", err)
	}
	return st, nil
}
