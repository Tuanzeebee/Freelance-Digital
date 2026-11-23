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

// BuyerStats are one currency's buyer figures (spec "Financial definitions").
type BuyerStats struct {
	Spent         string `json:"spent"`
	Refunded      string `json:"refunded"`
	NetSpent      string `json:"net_spent"`
	Completed     string `json:"completed"`
	InEscrow      string `json:"in_escrow"`
	RefundPending string `json:"refund_pending"`
}

// SellerStats are one currency's seller figures.
type SellerStats struct {
	Sales      string `json:"sales"`
	PaidOut    string `json:"paid_out"`
	Held       string `json:"held"`
	Scheduled  string `json:"scheduled"`
	ClawedBack string `json:"clawed_back"`
}

// MonthlyEscrow is one VN month of one currency.
type MonthlyEscrow struct {
	Month    string `json:"month"`
	Currency string `json:"currency"`
	Spent    string `json:"spent"`
	Refunded string `json:"refunded"`
	Sales    string `json:"sales"`
}

// RecentOrder is one funded order of the account, on either side.
type RecentOrder struct {
	OrderID   uuid.UUID `json:"order_id"`
	OrderCode string    `json:"order_code"`
	Side      string    `json:"side"`
	AssetID   uuid.UUID `json:"asset_id"`
	Currency  string    `json:"currency"`
	Amount    string    `json:"amount"`
	Status    string    `json:"status"`
	At        time.Time `json:"at"`
}

// EscrowStats is GET /me/escrow-stats.
type EscrowStats struct {
	AsOf        time.Time              `json:"as_of"`
	Buyer       map[string]BuyerStats  `json:"buyer"`
	Seller      map[string]SellerStats `json:"seller"`
	Monthly     []MonthlyEscrow        `json:"monthly"`
	Recent      []RecentOrder          `json:"recent"`
	RecentTotal int                    `json:"recent_total"`
}

// orderRefundReasons are refunds of money that funded an order (spec D10):
// a lost dispute, an admin clawback, an upheld post-release claim (ADR-053,
// which goes through the same clawback). Other reasons return a payment
// that never funded an order.
const orderRefundReasons = `('dispute_buyer','clawback','post_release_claim')`

// inRange is the flow filter on a timestamp column; $2 = from (nullable), $3 = to.
func inRange(col string) string {
	return col + ` >= coalesce($2::timestamptz, '-infinity') AND ` + col + ` < $3`
}

// EscrowStats reads the account's escrow figures in one consistent snapshot.
func (s *Store) EscrowStats(ctx context.Context, accountID uuid.UUID, r StatsRange) (*EscrowStats, error) {
	st := &EscrowStats{Buyer: map[string]BuyerStats{}, Seller: map[string]SellerStats{},
		Monthly: []MonthlyEscrow{}, Recent: []RecentOrder{}}
	err := pgx.BeginTxFunc(ctx, s.pool, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly},
		func(tx pgx.Tx) error {
			if err := tx.QueryRow(ctx, `SELECT now()`).Scan(&st.AsOf); err != nil {
				return fmt.Errorf("as_of: %w", err)
			}
			args := []any{accountID, r.From, r.To}
			if err := buyerStats(ctx, tx, args, st); err != nil {
				return err
			}
			if err := sellerStats(ctx, tx, args, st); err != nil {
				return err
			}
			if err := monthlyEscrow(ctx, tx, args, st); err != nil {
				return err
			}
			return recentOrders(ctx, tx, append(args, r.Limit), st)
		})
	if err != nil {
		return nil, fmt.Errorf("Store.EscrowStats: %w", err)
	}
	return st, nil
}

func buyerStats(ctx context.Context, tx pgx.Tx, args []any, st *EscrowStats) error {
	rows, err := tx.Query(ctx, `
		WITH o AS (SELECT id, currency, amount, status, funded_at, completed_at
			FROM escrow.orders WHERE buyer_id = $1 AND funded_at IS NOT NULL),
		ob AS (SELECT currency,
			coalesce(sum(amount) FILTER (WHERE `+inRange("funded_at")+`), 0) spent,
			coalesce(sum(amount) FILTER (WHERE status = 'COMPLETED' AND `+inRange("completed_at")+`), 0) completed,
			coalesce(sum(amount) FILTER (WHERE status IN ('CLAIM_WINDOW','DISPUTED')), 0) in_escrow,
			coalesce(sum(amount) FILTER (WHERE status = 'REFUND_PENDING'), 0) pending_orders
			FROM o GROUP BY currency),
		rb AS (SELECT f.currency,
			coalesce(sum(f.amount) FILTER (WHERE f.status = 'REFUNDED' AND `+inRange("f.executed_at")+`), 0) refunded,
			-- a dispute refund still owed is already counted by its REFUND_PENDING order
			coalesce(sum(f.amount) FILTER (WHERE f.status = 'REQUESTED' AND f.reason <> 'dispute_buyer'), 0) pending
			FROM escrow.refunds f JOIN o ON o.id = f.order_id
			WHERE f.reason IN `+orderRefundReasons+` GROUP BY f.currency)
		SELECT ob.currency, ob.spent::text, coalesce(rb.refunded, 0)::text,
			(ob.spent - coalesce(rb.refunded, 0))::text, ob.completed::text, ob.in_escrow::text,
			(ob.pending_orders + coalesce(rb.pending, 0))::text
		FROM ob LEFT JOIN rb USING (currency)`, args...)
	if err != nil {
		return fmt.Errorf("buyer: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var cur string
		var b BuyerStats
		if err := rows.Scan(&cur, &b.Spent, &b.Refunded, &b.NetSpent, &b.Completed, &b.InEscrow, &b.RefundPending); err != nil {
			return fmt.Errorf("buyer: %w", err)
		}
		st.Buyer[cur] = b
	}
	if err := rows.Err(); err != nil {
		return fmt.Errorf("buyer: %w", err)
	}
	return nil
}

func sellerStats(ctx context.Context, tx pgx.Tx, args []any, st *EscrowStats) error {
	rows, err := tx.Query(ctx, `
		WITH o AS (SELECT id, currency, seller_net, status, completed_at
			FROM escrow.orders WHERE seller_id = $1 AND funded_at IS NOT NULL),
		os AS (SELECT currency,
			coalesce(sum(seller_net) FILTER (WHERE status = 'COMPLETED' AND `+inRange("completed_at")+`), 0) sales,
			coalesce(sum(seller_net) FILTER (WHERE status IN ('CLAIM_WINDOW','DISPUTED')), 0) held
			FROM o GROUP BY currency),
		h AS (SELECT h.currency,
			coalesce(sum(h.amount) FILTER (WHERE h.status = 'HELD'), 0) held,
			coalesce(sum(h.clawed_amount), 0) clawed
			FROM escrow.holdbacks h JOIN o ON o.id = h.order_id GROUP BY h.currency),
		p AS (SELECT currency,
			coalesce(sum(amount) FILTER (WHERE status = 'PAID' AND `+inRange("executed_at")+`), 0) paid,
			coalesce(sum(amount) FILTER (WHERE status = 'SCHEDULED'), 0) scheduled
			FROM escrow.payouts WHERE seller_id = $1 GROUP BY currency)
		SELECT os.currency, os.sales::text, coalesce(p.paid, 0)::text,
			(os.held + coalesce(h.held, 0))::text, coalesce(p.scheduled, 0)::text, coalesce(h.clawed, 0)::text
		FROM os LEFT JOIN h USING (currency) LEFT JOIN p USING (currency)`, args...)
	if err != nil {
		return fmt.Errorf("seller: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var cur string
		var v SellerStats
		if err := rows.Scan(&cur, &v.Sales, &v.PaidOut, &v.Held, &v.Scheduled, &v.ClawedBack); err != nil {
			return fmt.Errorf("seller: %w", err)
		}
		st.Seller[cur] = v
	}
	if err := rows.Err(); err != nil {
		return fmt.Errorf("seller: %w", err)
	}
	return nil
}

const vnMonth = `to_char(%s AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM')`

func month(col string) string { return fmt.Sprintf(vnMonth, col) }

func monthlyEscrow(ctx context.Context, tx pgx.Tx, args []any, st *EscrowStats) error {
	rows, err := tx.Query(ctx, `
		WITH ev AS (
			SELECT `+month("funded_at")+` m, currency, amount spent, 0::numeric refunded, 0::numeric sales
				FROM escrow.orders WHERE buyer_id = $1 AND funded_at IS NOT NULL AND `+inRange("funded_at")+`
			UNION ALL
			SELECT `+month("f.executed_at")+`, f.currency, 0, f.amount, 0
				FROM escrow.refunds f JOIN escrow.orders o ON o.id = f.order_id
				WHERE o.buyer_id = $1 AND f.status = 'REFUNDED' AND f.reason IN `+orderRefundReasons+`
				  AND `+inRange("f.executed_at")+`
			UNION ALL
			SELECT `+month("completed_at")+`, currency, 0, 0, seller_net
				FROM escrow.orders WHERE seller_id = $1 AND status = 'COMPLETED' AND `+inRange("completed_at")+`)
		SELECT m, currency, sum(spent)::text, sum(refunded)::text, sum(sales)::text
		FROM ev GROUP BY m, currency ORDER BY m, currency`, args...)
	if err != nil {
		return fmt.Errorf("monthly: %w", err)
	}
	st.Monthly, err = pgx.CollectRows(rows, func(r pgx.CollectableRow) (MonthlyEscrow, error) {
		var m MonthlyEscrow
		return m, r.Scan(&m.Month, &m.Currency, &m.Spent, &m.Refunded, &m.Sales)
	})
	if err != nil {
		return fmt.Errorf("monthly: %w", err)
	}
	return nil
}

func recentOrders(ctx context.Context, tx pgx.Tx, args []any, st *EscrowStats) error {
	rows, err := tx.Query(ctx, `
		SELECT id, order_code, CASE WHEN buyer_id = $1 THEN 'buyer' ELSE 'seller' END, asset_id, currency,
			(CASE WHEN buyer_id = $1 THEN amount ELSE seller_net END)::text, status,
			coalesce(completed_at, funded_at) at, count(*) OVER ()
		FROM escrow.orders
		WHERE (buyer_id = $1 OR seller_id = $1) AND funded_at IS NOT NULL
		  AND `+inRange("coalesce(completed_at, funded_at)")+`
		ORDER BY at DESC, id LIMIT $4`, args...)
	if err != nil {
		return fmt.Errorf("recent: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var o RecentOrder
		if err := rows.Scan(&o.OrderID, &o.OrderCode, &o.Side, &o.AssetID, &o.Currency, &o.Amount, &o.Status,
			&o.At, &st.RecentTotal); err != nil {
			return fmt.Errorf("recent: %w", err)
		}
		st.Recent = append(st.Recent, o)
	}
	if err := rows.Err(); err != nil {
		return fmt.Errorf("recent: %w", err)
	}
	return nil
}
