package repository

import (
	"context"
	"errors"
	"fmt"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/entity"
)

// Plans lists every plan, cheapest first.
func (s *Store) Plans(ctx context.Context) ([]entity.Plan, error) {
	rows, err := s.pool.Query(ctx, `SELECT `+planCols+` FROM billing.plans ORDER BY price_vnd`)
	if err != nil {
		return nil, fmt.Errorf("Store.Plans: %w", err)
	}
	ps, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (entity.Plan, error) { return scanPlan(r) })
	if err != nil {
		return nil, fmt.Errorf("Store.Plans: %w", err)
	}
	return ps, nil
}

// AIActions lists the enabled AI actions and their credit prices.
func (s *Store) AIActions(ctx context.Context) ([]entity.AIAction, error) {
	rows, err := s.pool.Query(ctx, `SELECT code, short_cost, long_cost, long_threshold_chars, max_input_chars, enabled
		FROM billing.ai_actions WHERE enabled ORDER BY code`)
	if err != nil {
		return nil, fmt.Errorf("Store.AIActions: %w", err)
	}
	as, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (entity.AIAction, error) {
		var a entity.AIAction
		return a, r.Scan(&a.Code, &a.ShortCost, &a.LongCost, &a.LongThresholdChars, &a.MaxInputChars, &a.Enabled)
	})
	if err != nil {
		return nil, fmt.Errorf("Store.AIActions: %w", err)
	}
	return as, nil
}

// LiveSubscription is the account's active or grace subscription, or nil.
func (t *Tx) LiveSubscription(ctx context.Context, id uuid.UUID) (*entity.Subscription, error) {
	var s entity.Subscription
	err := t.tx.QueryRow(ctx, `SELECT id, account_id, plan_code, rail, status, current_period_start, current_period_end,
		grace_ends_at, renew FROM billing.subscriptions WHERE account_id = $1 AND status IN ('active','grace')`, id).
		Scan(&s.ID, &s.AccountID, &s.PlanCode, &s.Rail, &s.Status, &s.CurrentPeriodStart, &s.CurrentPeriodEnd, &s.GraceEndsAt, &s.Renew)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("Tx.LiveSubscription: %w", err)
	}
	return &s, nil
}

// Wallet reads a wallet without locking it.
func (t *Tx) Wallet(ctx context.Context, id uuid.UUID) (entity.Wallet, error) {
	w, err := scanWallet(t.tx.QueryRow(ctx, `SELECT `+walletCols+` FROM billing.credit_wallets WHERE account_id = $1`, id))
	if errors.Is(err, pgx.ErrNoRows) {
		return w, fmt.Errorf("Tx.Wallet: %w", ErrNotFound)
	}
	if err != nil {
		return w, fmt.Errorf("Tx.Wallet: %w", err)
	}
	return w, nil
}

// CreditTxPage lists an account's ledger, newest first, with ids below before (0 = first page).
func (s *Store) CreditTxPage(ctx context.Context, id uuid.UUID, before int64, limit int) ([]entity.CreditTx, error) {
	rows, err := s.pool.Query(ctx, `SELECT id, kind, amount, generation_id, COALESCE(reason, ''), created_at
		FROM billing.credit_transactions WHERE account_id = $1 AND ($2 = 0 OR id < $2)
		ORDER BY id DESC LIMIT $3`, id, before, limit)
	if err != nil {
		return nil, fmt.Errorf("Store.CreditTxPage: %w", err)
	}
	txs, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (entity.CreditTx, error) {
		var c entity.CreditTx
		return c, r.Scan(&c.ID, &c.Kind, &c.Amount, &c.GenerationID, &c.Reason, &c.CreatedAt)
	})
	if err != nil {
		return nil, fmt.Errorf("Store.CreditTxPage: %w", err)
	}
	return txs, nil
}
