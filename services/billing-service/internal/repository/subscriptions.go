package repository

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/entity"
)

const subCols = `id, account_id, plan_code, rail, status, current_period_start, current_period_end, grace_ends_at, renew,
	COALESCE(stripe_subscription_id,'')`

func scanSub(r pgx.Row) (entity.Subscription, error) {
	var s entity.Subscription
	err := r.Scan(&s.ID, &s.AccountID, &s.PlanCode, &s.Rail, &s.Status, &s.CurrentPeriodStart, &s.CurrentPeriodEnd,
		&s.GraceEndsAt, &s.Renew, &s.StripeSubscriptionID)
	return s, err
}

// LockLiveSubscription reads the account's active or grace subscription FOR NO KEY UPDATE, or nil.
func (t *Tx) LockLiveSubscription(ctx context.Context, account uuid.UUID) (*entity.Subscription, error) {
	s, err := scanSub(t.tx.QueryRow(ctx, `SELECT `+subCols+` FROM billing.subscriptions
		WHERE account_id = $1 AND status IN ('active','grace') FOR NO KEY UPDATE`, account))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("Tx.LockLiveSubscription: %w", err)
	}
	return &s, nil
}

// InsertSubscription writes a new active subscription (renew as given: paid plans renew, granted ones do not).
func (t *Tx) InsertSubscription(ctx context.Context, s entity.Subscription) error {
	if _, err := t.tx.Exec(ctx, `INSERT INTO billing.subscriptions (id, account_id, plan_code, rail, status,
		current_period_start, current_period_end, renew, stripe_subscription_id)
		VALUES ($1,$2,$3,$4,'active',$5,$6,$8,NULLIF($7,''))`,
		s.ID, s.AccountID, s.PlanCode, s.Rail, s.CurrentPeriodStart, s.CurrentPeriodEnd, s.StripeSubscriptionID, s.Renew); err != nil {
		return fmt.Errorf("Tx.InsertSubscription: %w", err)
	}
	return nil
}

// StartPeriod makes a subscription active on plan for [start, end) on the rail that paid it,
// clearing grace and the renewal reminder of the previous period. A paid period renews again.
func (t *Tx) StartPeriod(ctx context.Context, id uuid.UUID, plan, rail, stripeSub string, start, end time.Time) error {
	if _, err := t.tx.Exec(ctx, `UPDATE billing.subscriptions SET plan_code = $2, rail = $3,
		stripe_subscription_id = NULLIF($4,''), status = 'active', renew = true, current_period_start = $5,
		current_period_end = $6, grace_ends_at = NULL, reminded_at = NULL, updated_at = now()
		WHERE id = $1`, id, plan, rail, stripeSub, start, end); err != nil {
		return fmt.Errorf("Tx.StartPeriod: %w", err)
	}
	return nil
}

// SetIntroUsed records that the account has had the Plus intro price.
func (t *Tx) SetIntroUsed(ctx context.Context, account uuid.UUID, at time.Time) error {
	if _, err := t.tx.Exec(ctx, `UPDATE billing.accounts SET intro_used_at = $2, updated_at = $2
		WHERE account_id = $1 AND intro_used_at IS NULL`, account, at); err != nil {
		return fmt.Errorf("Tx.SetIntroUsed: %w", err)
	}
	return nil
}

// SubTx is one billing.subscription_transactions row to append.
type SubTx struct {
	AccountID      *uuid.UUID
	SubscriptionID *uuid.UUID
	InvoiceID      *uuid.UUID
	Kind           string
	Provider       string
	ProviderTxnID  string
	AmountVND      *int64
	PlanFrom       string
	PlanTo         string
	Actor          string
	Note           string
}

// InsertSubTx appends a history row and reports whether it was written: a payment_received row
// for a (provider, txn) already processed hits uq_subtx_provider and is skipped.
func (t *Tx) InsertSubTx(ctx context.Context, r SubTx) (bool, error) {
	tag, err := t.tx.Exec(ctx, `INSERT INTO billing.subscription_transactions (account_id, subscription_id, invoice_id,
		kind, provider, provider_txn_id, amount_vnd, plan_from, plan_to, actor, note)
		VALUES ($1,$2,$3,$4,NULLIF($5,''),NULLIF($6,''),$7,NULLIF($8,''),NULLIF($9,''),$10,NULLIF($11,''))
		ON CONFLICT DO NOTHING`, r.AccountID, r.SubscriptionID, r.InvoiceID, r.Kind, r.Provider, r.ProviderTxnID,
		r.AmountVND, r.PlanFrom, r.PlanTo, r.Actor, r.Note)
	if err != nil {
		return false, fmt.Errorf("Tx.InsertSubTx: %w", err)
	}
	return tag.RowsAffected() == 1, nil
}

// AddCredits grants n extra credits to the current period and moves the period to [start, end).
func (t *Tx) AddCredits(ctx context.Context, account uuid.UUID, n int, start, end time.Time) error {
	if _, err := t.tx.Exec(ctx, `UPDATE billing.credit_wallets SET balance = balance + $2,
		period_granted = period_granted + $2, period_start = $3, period_end = $4, updated_at = now()
		WHERE account_id = $1`, account, n, start, end); err != nil {
		return fmt.Errorf("Tx.AddCredits: %w", err)
	}
	return nil
}

// LockSubByStripeID reads the subscription linked to a Stripe subscription FOR NO KEY UPDATE, or nil.
func (t *Tx) LockSubByStripeID(ctx context.Context, stripeSub string) (*entity.Subscription, error) {
	s, err := scanSub(t.tx.QueryRow(ctx, `SELECT `+subCols+` FROM billing.subscriptions
		WHERE stripe_subscription_id = $1 FOR NO KEY UPDATE`, stripeSub))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("Tx.LockSubByStripeID: %w", err)
	}
	return &s, nil
}
