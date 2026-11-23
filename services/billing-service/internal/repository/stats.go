package repository

import (
	"context"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// StatsRange is a half-open [From, To) range of instants; From nil = no lower bound.
type StatsRange struct {
	From  *time.Time
	To    time.Time
	Limit int
}

// MonthlyBilling is one VN month of real plan money (vietqr only).
type MonthlyBilling struct {
	Month   string `json:"month"`
	PaidVND int64  `json:"paid_vnd"`
}

// PaidInvoice is one paid invoice of either rail; stripe is test mode only (spec D9).
type PaidInvoice struct {
	InvoiceID uuid.UUID `json:"invoice_id"`
	Number    string    `json:"number"`
	PlanCode  string    `json:"plan_code"`
	Rail      string    `json:"rail"`
	AmountVND int64     `json:"amount_vnd"`
	PaidAt    time.Time `json:"paid_at"`
}

// BillingStats is GET /billing/stats.
type BillingStats struct {
	AsOf        time.Time        `json:"as_of"`
	PlanCode    string           `json:"plan_code"`
	PaidVND     int64            `json:"paid_vnd"`
	CreditsUsed int64            `json:"credits_used"`
	Monthly     []MonthlyBilling `json:"monthly"`
	Recent      []PaidInvoice    `json:"recent"`
	RecentTotal int              `json:"recent_total"`
}

// inRange is the flow filter on a timestamp column; $2 = from (nullable), $3 = to.
func inRange(col string) string {
	return col + ` >= coalesce($2::timestamptz, '-infinity') AND ` + col + ` < $3`
}

// BillingStats reads the account's plan money and credit use in one consistent snapshot. An account
// billing-service never saw gets zeros and plan free; nothing is created.
func (s *Store) BillingStats(ctx context.Context, accountID uuid.UUID, r StatsRange) (*BillingStats, error) {
	st := &BillingStats{Monthly: []MonthlyBilling{}, Recent: []PaidInvoice{}}
	args := []any{accountID, r.From, r.To}
	err := pgx.BeginTxFunc(ctx, s.pool, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly},
		func(tx pgx.Tx) error {
			if err := tx.QueryRow(ctx, `SELECT now(),
				coalesce((SELECT plan_code FROM billing.subscriptions WHERE account_id = $1 AND status IN ('active','grace')), 'free'),
				(SELECT coalesce(sum(amount_vnd), 0)::bigint FROM billing.invoices
					WHERE account_id = $1 AND status = 'paid' AND rail = 'vietqr' AND `+inRange("paid_at")+`),
				-- a generation's cost is its hold (−cost); commit writes 0 and is what makes it spent (V9)
				(SELECT coalesce(-sum(h.amount), 0)::bigint FROM billing.credit_transactions c
					JOIN billing.credit_transactions h ON h.generation_id = c.generation_id AND h.kind = 'hold'
					WHERE c.account_id = $1 AND c.kind = 'commit' AND `+inRange("c.created_at")+`)`, args...).
				Scan(&st.AsOf, &st.PlanCode, &st.PaidVND, &st.CreditsUsed); err != nil {
				return fmt.Errorf("totals: %w", err)
			}
			rows, err := tx.Query(ctx, `SELECT to_char(paid_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM') m,
					sum(amount_vnd)::bigint
				FROM billing.invoices WHERE account_id = $1 AND status = 'paid' AND rail = 'vietqr' AND `+inRange("paid_at")+`
				GROUP BY m ORDER BY m`, args...)
			if err != nil {
				return fmt.Errorf("monthly: %w", err)
			}
			if st.Monthly, err = pgx.CollectRows(rows, func(r pgx.CollectableRow) (MonthlyBilling, error) {
				var m MonthlyBilling
				return m, r.Scan(&m.Month, &m.PaidVND)
			}); err != nil {
				return fmt.Errorf("monthly: %w", err)
			}
			rows, err = tx.Query(ctx, `SELECT id, number, plan_code, rail, amount_vnd, paid_at, count(*) OVER ()
				FROM billing.invoices WHERE account_id = $1 AND status = 'paid' AND `+inRange("paid_at")+`
				ORDER BY paid_at DESC, id LIMIT $4`, append(args, r.Limit)...)
			if err != nil {
				return fmt.Errorf("recent: %w", err)
			}
			defer rows.Close()
			for rows.Next() {
				var p PaidInvoice
				if err := rows.Scan(&p.InvoiceID, &p.Number, &p.PlanCode, &p.Rail, &p.AmountVND, &p.PaidAt, &st.RecentTotal); err != nil {
					return fmt.Errorf("recent: %w", err)
				}
				st.Recent = append(st.Recent, p)
			}
			return rows.Err()
		})
	if err != nil {
		return nil, fmt.Errorf("Store.BillingStats: %w", err)
	}
	return st, nil
}
