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

// Due selects which subscriptions a sweep step handles.
type Due int

const (
	DueReminder Due = iota // VietQR, renewing, not reminded, within 3 days of the period end
	DueGrace               // active, period ended
	DueExpiry              // grace ended
)

var dueWhere = map[Due]string{
	DueReminder: `status = 'active' AND rail = 'vietqr' AND renew AND reminded_at IS NULL
		AND current_period_end - interval '3 days' <= $1`,
	DueGrace:  `status = 'active' AND current_period_end <= $1`,
	DueExpiry: `status = 'grace' AND grace_ends_at <= $1`,
}

// DueSubscriptions locks up to limit subscriptions due for a sweep step. SKIP LOCKED lets several
// pods sweep at once; a row another sweep already moved no longer matches.
func (t *Tx) DueSubscriptions(ctx context.Context, due Due, now time.Time, limit int) ([]entity.Subscription, error) {
	rows, err := t.tx.Query(ctx, `SELECT `+subCols+` FROM billing.subscriptions WHERE `+dueWhere[due]+`
		ORDER BY current_period_end LIMIT $2 FOR NO KEY UPDATE SKIP LOCKED`, now, limit)
	if err != nil {
		return nil, fmt.Errorf("Tx.DueSubscriptions: %w", err)
	}
	ss, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (entity.Subscription, error) { return scanSub(r) })
	if err != nil {
		return nil, fmt.Errorf("Tx.DueSubscriptions: %w", err)
	}
	return ss, nil
}

// ExpireInvoices marks open invoices past their expiry expired.
func (t *Tx) ExpireInvoices(ctx context.Context, now time.Time) error {
	if _, err := t.tx.Exec(ctx, `UPDATE billing.invoices SET status = 'expired'
		WHERE status = 'open' AND expires_at <= $1`, now); err != nil {
		return fmt.Errorf("Tx.ExpireInvoices: %w", err)
	}
	return nil
}

// SetReminded records that the renewal reminder of the current period went out.
func (t *Tx) SetReminded(ctx context.Context, id uuid.UUID, at time.Time) error {
	if _, err := t.tx.Exec(ctx, `UPDATE billing.subscriptions SET reminded_at = $2, updated_at = now() WHERE id = $1`,
		id, at); err != nil {
		return fmt.Errorf("Tx.SetReminded: %w", err)
	}
	return nil
}

// SetSubStatus moves a subscription to status; graceEnds is kept only for grace.
func (t *Tx) SetSubStatus(ctx context.Context, id uuid.UUID, status string, graceEnds *time.Time) error {
	if _, err := t.tx.Exec(ctx, `UPDATE billing.subscriptions SET status = $2, grace_ends_at = $3, updated_at = now()
		WHERE id = $1`, id, status, graceEnds); err != nil {
		return fmt.Errorf("Tx.SetSubStatus: %w", err)
	}
	return nil
}

// SetRenew turns auto-renewal reminders on or off.
func (t *Tx) SetRenew(ctx context.Context, id uuid.UUID, renew bool) error {
	if _, err := t.tx.Exec(ctx, `UPDATE billing.subscriptions SET renew = $2, updated_at = now() WHERE id = $1`,
		id, renew); err != nil {
		return fmt.Errorf("Tx.SetRenew: %w", err)
	}
	return nil
}

const subTxCols = `id, account_id, subscription_id, invoice_id, kind, COALESCE(provider,''), COALESCE(provider_txn_id,''),
	amount_vnd, COALESCE(plan_from,''), COALESCE(plan_to,''), actor, COALESCE(note,''), created_at`

func scanSubTx(r pgx.Row) (entity.SubscriptionTx, error) {
	var s entity.SubscriptionTx
	err := r.Scan(&s.ID, &s.AccountID, &s.SubscriptionID, &s.InvoiceID, &s.Kind, &s.Provider, &s.ProviderTxnID,
		&s.AmountVND, &s.PlanFrom, &s.PlanTo, &s.Actor, &s.Note, &s.CreatedAt)
	return s, err
}

func collectSubTx(rows pgx.Rows, op string) ([]entity.SubscriptionTx, error) {
	ss, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (entity.SubscriptionTx, error) { return scanSubTx(r) })
	if err != nil {
		return nil, fmt.Errorf("%s: %w", op, err)
	}
	return ss, nil
}

// SubTxPage returns one page of the account's plan history and how many rows the filter matches.
func (s *Store) SubTxPage(ctx context.Context, account uuid.UUID, q entity.PageQuery) ([]entity.SubscriptionTx, int, error) {
	total, err := s.countRange(ctx, "billing.subscription_transactions", account, q)
	if err != nil {
		return nil, 0, fmt.Errorf("Store.SubTxPage: count: %w", err)
	}
	rows, err := s.pool.Query(ctx, `SELECT `+subTxCols+` FROM billing.subscription_transactions`+accountRange+
		orderBy(q.Asc, "id")+` LIMIT $4 OFFSET $5`, account, q.From, q.To, q.Size, (q.Page-1)*q.Size)
	if err != nil {
		return nil, 0, fmt.Errorf("Store.SubTxPage: %w", err)
	}
	items, err := collectSubTx(rows, "Store.SubTxPage")
	return items, total, err
}

// unresolved: a mismatch with no mismatch_resolved row for the same (provider, txn).
const unresolved = `m.kind = 'payment_mismatch' AND NOT EXISTS (SELECT 1 FROM billing.subscription_transactions r
	WHERE r.kind = 'mismatch_resolved' AND r.provider = m.provider AND r.provider_txn_id = m.provider_txn_id)`

// UnresolvedMismatches lists payments waiting for an admin, oldest first.
func (s *Store) UnresolvedMismatches(ctx context.Context, limit int) ([]entity.SubscriptionTx, error) {
	rows, err := s.pool.Query(ctx, `SELECT `+subTxCols+` FROM billing.subscription_transactions m
		WHERE `+unresolved+` ORDER BY id LIMIT $1`, limit)
	if err != nil {
		return nil, fmt.Errorf("Store.UnresolvedMismatches: %w", err)
	}
	return collectSubTx(rows, "Store.UnresolvedMismatches")
}

// LockMismatch reads a payment_mismatch row FOR NO KEY UPDATE and reports whether it is still unresolved.
func (t *Tx) LockMismatch(ctx context.Context, id int64) (*entity.SubscriptionTx, bool, error) {
	m, err := scanSubTx(t.tx.QueryRow(ctx, `SELECT `+subTxCols+` FROM billing.subscription_transactions
		WHERE id = $1 AND kind = 'payment_mismatch' FOR NO KEY UPDATE`, id))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, false, fmt.Errorf("Tx.LockMismatch: %w", ErrNotFound)
	}
	if err != nil {
		return nil, false, fmt.Errorf("Tx.LockMismatch: %w", err)
	}
	var open bool
	if err := t.tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM billing.subscription_transactions m
		WHERE m.id = $1 AND `+unresolved+`)`, id).Scan(&open); err != nil {
		return nil, false, fmt.Errorf("Tx.LockMismatch: %w", err)
	}
	return &m, open, nil
}
