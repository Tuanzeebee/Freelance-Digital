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

// InsertAudit appends one admin write to billing.admin_audit.
func (t *Tx) InsertAudit(ctx context.Context, e entity.AuditEntry) error {
	if _, err := t.tx.Exec(ctx, `INSERT INTO billing.admin_audit (admin_id, action, account_id, target, before, after, reason)
		VALUES ($1,$2,$3,NULLIF($4,''),$5,$6,$7)`, e.AdminID, e.Action, e.AccountID, e.Target,
		nullJSON(e.Before), nullJSON(e.After), e.Reason); err != nil {
		return fmt.Errorf("Tx.InsertAudit: %w", err)
	}
	return nil
}

func nullJSON(b []byte) any {
	if len(b) == 0 {
		return nil
	}
	return string(b)
}

// RecentConfigAudit lists the latest plan and AI action changes, newest first.
func (s *Store) RecentConfigAudit(ctx context.Context, limit int) ([]entity.AuditEntry, error) {
	rows, err := s.pool.Query(ctx, `SELECT id, admin_id, action, account_id, COALESCE(target,''), before, after, reason, created_at
		FROM billing.admin_audit WHERE action IN ('update_plan','update_ai_action') ORDER BY created_at DESC, id DESC LIMIT $1`, limit)
	if err != nil {
		return nil, fmt.Errorf("Store.RecentConfigAudit: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (entity.AuditEntry, error) {
		var e entity.AuditEntry
		err := r.Scan(&e.ID, &e.AdminID, &e.Action, &e.AccountID, &e.Target, &e.Before, &e.After, &e.Reason, &e.CreatedAt)
		return e, err
	})
	if err != nil {
		return nil, fmt.Errorf("Store.RecentConfigAudit: %w", err)
	}
	return out, nil
}

// LockPlan reads one plan FOR UPDATE: two admins editing it apply one after the other.
func (t *Tx) LockPlan(ctx context.Context, code string) (entity.Plan, error) {
	p, err := scanPlan(t.tx.QueryRow(ctx, `SELECT `+planCols+` FROM billing.plans WHERE code = $1 FOR UPDATE`, code))
	if errors.Is(err, pgx.ErrNoRows) {
		return p, fmt.Errorf("Tx.LockPlan %s: %w", code, ErrNotFound)
	}
	if err != nil {
		return p, fmt.Errorf("Tx.LockPlan: %w", err)
	}
	return p, nil
}

// UpdatePlan writes the admin-editable fields of a plan.
func (t *Tx) UpdatePlan(ctx context.Context, p entity.Plan) error {
	if _, err := t.tx.Exec(ctx, `UPDATE billing.plans SET price_vnd = $2, intro_price_vnd = $3, project_limit = $4,
		period_credits = $5, updated_at = now() WHERE code = $1`,
		p.Code, p.PriceVND, p.IntroPriceVND, p.ProjectLimit, p.PeriodCredits); err != nil {
		return fmt.Errorf("Tx.UpdatePlan: %w", err)
	}
	return nil
}

const aiActionCols = `code, short_cost, long_cost, long_threshold_chars, max_input_chars, enabled`

func scanAIAction(r pgx.Row) (entity.AIAction, error) {
	var a entity.AIAction
	err := r.Scan(&a.Code, &a.ShortCost, &a.LongCost, &a.LongThresholdChars, &a.MaxInputChars, &a.Enabled)
	return a, err
}

// AllAIActions lists every AI action, disabled ones too.
func (s *Store) AllAIActions(ctx context.Context) ([]entity.AIAction, error) {
	rows, err := s.pool.Query(ctx, `SELECT `+aiActionCols+` FROM billing.ai_actions ORDER BY code`)
	if err != nil {
		return nil, fmt.Errorf("Store.AllAIActions: %w", err)
	}
	as, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (entity.AIAction, error) { return scanAIAction(r) })
	if err != nil {
		return nil, fmt.Errorf("Store.AllAIActions: %w", err)
	}
	return as, nil
}

// LockAIAction reads one AI action FOR UPDATE.
func (t *Tx) LockAIAction(ctx context.Context, code string) (entity.AIAction, error) {
	a, err := scanAIAction(t.tx.QueryRow(ctx, `SELECT `+aiActionCols+` FROM billing.ai_actions WHERE code = $1 FOR UPDATE`, code))
	if errors.Is(err, pgx.ErrNoRows) {
		return a, fmt.Errorf("Tx.LockAIAction %s: %w", code, ErrNotFound)
	}
	if err != nil {
		return a, fmt.Errorf("Tx.LockAIAction: %w", err)
	}
	return a, nil
}

// UpdateAIAction writes an AI action's credit prices and switch.
func (t *Tx) UpdateAIAction(ctx context.Context, a entity.AIAction) error {
	if _, err := t.tx.Exec(ctx, `UPDATE billing.ai_actions SET short_cost = $2, long_cost = $3, long_threshold_chars = $4,
		max_input_chars = $5, enabled = $6 WHERE code = $1`,
		a.Code, a.ShortCost, a.LongCost, a.LongThresholdChars, a.MaxInputChars, a.Enabled); err != nil {
		return fmt.Errorf("Tx.UpdateAIAction: %w", err)
	}
	return nil
}

// livePlanSQL is each billing account's current plan: its live subscription's, else free.
const livePlanSQL = `SELECT a.account_id, COALESCE(s.plan_code, 'free') AS plan FROM billing.accounts a
	LEFT JOIN billing.subscriptions s ON s.account_id = a.account_id AND s.status IN ('active','grace')`

// PlanAccountCounts is the number of accounts on each plan right now.
func (s *Store) PlanAccountCounts(ctx context.Context) (map[string]int, error) {
	rows, err := s.pool.Query(ctx, `SELECT plan, count(*) FROM (`+livePlanSQL+`) p GROUP BY plan`)
	if err != nil {
		return nil, fmt.Errorf("Store.PlanAccountCounts: %w", err)
	}
	defer rows.Close()
	out := map[string]int{entity.PlanFree: 0, entity.PlanPlus: 0, entity.PlanPro: 0}
	for rows.Next() {
		var code string
		var n int
		if err := rows.Scan(&code, &n); err != nil {
			return nil, fmt.Errorf("Store.PlanAccountCounts: %w", err)
		}
		out[code] = n
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("Store.PlanAccountCounts: %w", err)
	}
	return out, nil
}

// PlanAccounts lists the accounts on plan code right now, in id order (the order they are locked in).
func (t *Tx) PlanAccounts(ctx context.Context, code string) ([]uuid.UUID, error) {
	rows, err := t.tx.Query(ctx, `SELECT account_id FROM (`+livePlanSQL+`) p WHERE plan = $1 ORDER BY account_id`, code)
	if err != nil {
		return nil, fmt.Errorf("Tx.PlanAccounts: %w", err)
	}
	ids, err := pgx.CollectRows(rows, pgx.RowTo[uuid.UUID])
	if err != nil {
		return nil, fmt.Errorf("Tx.PlanAccounts: %w", err)
	}
	return ids, nil
}

// ExtendPeriod moves a subscription's period end and makes it active again (leaving grace).
func (t *Tx) ExtendPeriod(ctx context.Context, id uuid.UUID, end time.Time) error {
	if _, err := t.tx.Exec(ctx, `UPDATE billing.subscriptions SET current_period_end = $2, status = 'active',
		grace_ends_at = NULL, reminded_at = NULL, updated_at = now() WHERE id = $1`, id, end); err != nil {
		return fmt.Errorf("Tx.ExtendPeriod: %w", err)
	}
	return nil
}

// AdjustBalance adds n (negative to take) to the spendable balance and the period's grant.
// The caller checked balance + n >= 0; held credits are never touched.
func (t *Tx) AdjustBalance(ctx context.Context, account uuid.UUID, n int) error {
	if _, err := t.tx.Exec(ctx, `UPDATE billing.credit_wallets SET balance = balance + $2,
		period_granted = GREATEST(period_granted + $2, 0), updated_at = now() WHERE account_id = $1`, account, n); err != nil {
		return fmt.Errorf("Tx.AdjustBalance: %w", err)
	}
	return nil
}
