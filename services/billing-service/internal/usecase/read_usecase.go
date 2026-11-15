package usecase

import (
	"context"
	"fmt"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/repository"
)

// Catalog is what the pricing page needs: plans and AI credit prices (the web never hardcodes them).
type Catalog struct {
	Plans     []entity.Plan     `json:"plans"`
	AIActions []entity.AIAction `json:"ai_actions"`
}

// Catalog reads the plan catalog.
func (u *AccountUsecase) Catalog(ctx context.Context) (Catalog, error) {
	plans, err := u.store.Plans(ctx)
	if err != nil {
		return Catalog{}, fmt.Errorf("AccountUsecase.Catalog: %w", err)
	}
	actions, err := u.store.AIActions(ctx)
	if err != nil {
		return Catalog{}, fmt.Errorf("AccountUsecase.Catalog: %w", err)
	}
	return Catalog{Plans: plans, AIActions: actions}, nil
}

// Me is the account's billing state for GET /billing/me. ProjectLimit nil = unlimited.
type Me struct {
	Plan           string               `json:"plan"`
	Subscription   *entity.Subscription `json:"subscription"`
	ProjectLimit   *int                 `json:"project_limit"`
	Wallet         entity.Wallet        `json:"wallet"`
	IntroAvailable bool                 `json:"intro_available"`
}

// Me reads the caller's plan, limits and wallet, creating the account on first sight.
func (u *AccountUsecase) Me(ctx context.Context, id uuid.UUID) (Me, error) {
	var me Me
	err := u.store.InTx(ctx, func(tx *repository.Tx) error {
		if _, err := ensureAccount(ctx, tx, id, u.now().UTC()); err != nil {
			return err
		}
		acct, err := tx.LockAccount(ctx, id)
		if err != nil {
			return err
		}
		if me.Subscription, err = tx.LiveSubscription(ctx, id); err != nil {
			return err
		}
		me.Plan = entity.PlanFree
		if me.Subscription != nil {
			me.Plan = me.Subscription.PlanCode
		}
		plan, err := tx.Plan(ctx, me.Plan)
		if err != nil {
			return err
		}
		me.ProjectLimit = EffectiveLimit(plan, acct)
		me.IntroAvailable = acct.IntroUsedAt == nil
		me.Wallet, err = tx.Wallet(ctx, id)
		return err
	})
	if err != nil {
		return Me{}, fmt.Errorf("AccountUsecase.Me: %w", err)
	}
	return me, nil
}

// CreditPageSize is the default page size of the credit ledger; MaxCreditPageSize caps a request.
const (
	CreditPageSize    = 20
	MaxCreditPageSize = 100
)

// CreditHistory returns one numbered page of the caller's credit ledger and the matching row count.
func (u *AccountUsecase) CreditHistory(ctx context.Context, id uuid.UUID, q entity.CreditTxQuery) ([]entity.CreditTx, int, error) {
	if q.Page < 1 || q.Size < 1 || q.Size > MaxCreditPageSize || (q.From != nil && q.To != nil && !q.From.Before(*q.To)) {
		return nil, 0, fmt.Errorf("AccountUsecase.CreditHistory: %w: page, size or date range", ErrValidation)
	}
	txs, total, err := u.store.CreditTxPage(ctx, id, q)
	if err != nil {
		return nil, 0, fmt.Errorf("AccountUsecase.CreditHistory: %w", err)
	}
	return txs, total, nil
}
