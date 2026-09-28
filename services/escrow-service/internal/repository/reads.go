package repository

import (
	"context"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// MoneyItem is one money movement of an order, for its timeline. Payer and
// payee details (account numbers, wallets, references) never appear here.
type MoneyItem struct {
	Kind     string // payment | refund | payout_main | payout_holdback | holdback
	Detail   string // payment: match status; refund: reason
	Status   string
	Currency string
	Amount   string // decimal
	At       time.Time
}

// OrderMoney returns an order's payments, refunds, payouts and holdback in time order.
func (s *Store) OrderMoney(ctx context.Context, orderID uuid.UUID) ([]MoneyItem, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT 'payment', match_status, 'RECEIVED', currency, amount::text, received_at FROM escrow.payments WHERE order_id = $1
		UNION ALL
		SELECT 'refund', reason, status, currency, amount::text, coalesce(executed_at, created_at) FROM escrow.refunds WHERE order_id = $1
		UNION ALL
		SELECT 'payout_' || kind, '', status, currency, amount::text, coalesce(executed_at, created_at) FROM escrow.payouts WHERE order_id = $1
		UNION ALL
		SELECT 'holdback', '', status, currency, amount::text, release_at FROM escrow.holdbacks WHERE order_id = $1
		ORDER BY 6, 1`, orderID)
	if err != nil {
		return nil, fmt.Errorf("Store.OrderMoney: %w", err)
	}
	items, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (MoneyItem, error) {
		var m MoneyItem
		return m, r.Scan(&m.Kind, &m.Detail, &m.Status, &m.Currency, &m.Amount, &m.At)
	})
	if err != nil {
		return nil, fmt.Errorf("Store.OrderMoney: %w", err)
	}
	return items, nil
}

// BuyerSummary is a buyer's orders per currency (amounts are decimals).
type BuyerSummary struct {
	Currency        string `json:"currency"`
	AwaitingPayment int    `json:"awaiting_payment"`
	InClaimWindow   int    `json:"in_claim_window"`
	Disputed        int    `json:"disputed"`
	Completed       int    `json:"completed"`
	InEscrow        string `json:"in_escrow"`        // paid, not yet released to the seller
	CompletedAmount string `json:"completed_amount"` // paid for completed purchases
	Refunded        string `json:"refunded"`         // refunds already executed
}

// SellerSummary is a seller's sales per currency (amounts are decimals).
type SellerSummary struct {
	Currency        string `json:"currency"`
	InClaimWindow   int    `json:"in_claim_window"`
	Disputed        int    `json:"disputed"`
	Completed       int    `json:"completed"`
	InEscrow        string `json:"in_escrow"` // seller_net still in claim window / dispute
	HoldbackHeld    string `json:"holdback_held"`
	PayoutScheduled string `json:"payout_scheduled"`
	PaidOut         string `json:"paid_out"`
}

// EscrowSummary aggregates an account's orders as buyer and as seller.
func (s *Store) EscrowSummary(ctx context.Context, accountID uuid.UUID) ([]BuyerSummary, []SellerSummary, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT o.currency,
			count(*) FILTER (WHERE o.status = 'AWAITING_PAYMENT'),
			count(*) FILTER (WHERE o.status = 'CLAIM_WINDOW'),
			count(*) FILTER (WHERE o.status = 'DISPUTED'),
			count(*) FILTER (WHERE o.status = 'COMPLETED'),
			coalesce(sum(o.amount) FILTER (WHERE o.status IN ('CLAIM_WINDOW','DISPUTED','REFUND_PENDING')), 0)::text,
			coalesce(sum(o.amount) FILTER (WHERE o.status = 'COMPLETED'), 0)::text,
			coalesce((SELECT sum(r.amount) FROM escrow.refunds r JOIN escrow.orders x ON x.id = r.order_id
				WHERE x.buyer_id = $1 AND r.currency = o.currency AND r.status = 'REFUNDED'), 0)::text
		FROM escrow.orders o WHERE o.buyer_id = $1 GROUP BY o.currency ORDER BY o.currency`, accountID)
	if err != nil {
		return nil, nil, fmt.Errorf("Store.EscrowSummary: buyer: %w", err)
	}
	buyer, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (BuyerSummary, error) {
		var b BuyerSummary
		return b, r.Scan(&b.Currency, &b.AwaitingPayment, &b.InClaimWindow, &b.Disputed, &b.Completed,
			&b.InEscrow, &b.CompletedAmount, &b.Refunded)
	})
	if err != nil {
		return nil, nil, fmt.Errorf("Store.EscrowSummary: buyer: %w", err)
	}
	rows, err = s.pool.Query(ctx, `
		SELECT o.currency,
			count(*) FILTER (WHERE o.status = 'CLAIM_WINDOW'),
			count(*) FILTER (WHERE o.status = 'DISPUTED'),
			count(*) FILTER (WHERE o.status = 'COMPLETED'),
			coalesce(sum(o.seller_net) FILTER (WHERE o.status IN ('CLAIM_WINDOW','DISPUTED')), 0)::text,
			coalesce((SELECT sum(h.amount) FROM escrow.holdbacks h JOIN escrow.orders x ON x.id = h.order_id
				WHERE x.seller_id = $1 AND h.currency = o.currency AND h.status = 'HELD'), 0)::text,
			coalesce((SELECT sum(p.amount) FROM escrow.payouts p
				WHERE p.seller_id = $1 AND p.currency = o.currency AND p.status = 'SCHEDULED'), 0)::text,
			coalesce((SELECT sum(p.amount) FROM escrow.payouts p
				WHERE p.seller_id = $1 AND p.currency = o.currency AND p.status = 'PAID'), 0)::text
		FROM escrow.orders o WHERE o.seller_id = $1 AND o.status <> 'AWAITING_PAYMENT'
		GROUP BY o.currency ORDER BY o.currency`, accountID)
	if err != nil {
		return nil, nil, fmt.Errorf("Store.EscrowSummary: seller: %w", err)
	}
	seller, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (SellerSummary, error) {
		var s SellerSummary
		return s, r.Scan(&s.Currency, &s.InClaimWindow, &s.Disputed, &s.Completed,
			&s.InEscrow, &s.HoldbackHeld, &s.PayoutScheduled, &s.PaidOut)
	})
	if err != nil {
		return nil, nil, fmt.Errorf("Store.EscrowSummary: seller: %w", err)
	}
	return buyer, seller, nil
}

// OpsStats are the operational gauges (worker /metrics, RUNBOOK alerts).
type OpsStats struct {
	Unmatched, AnchorFailed, PayoutsScheduled, RefundsRequested int
	HoldbacksOverdue, ClaimWindowOverdue, OutboxBacklog         int
	AnchorLag, PayoutOldest, RefundOldest                       float64 // seconds
}

// OpsStats reads every operational gauge in one round trip.
// ponytail: anchor lag anti-joins all events per scrape; keep a watermark of
// the last fully anchored created_at if order_events grows past millions.
func (s *Store) OpsStats(ctx context.Context) (OpsStats, error) {
	var st OpsStats
	err := s.pool.QueryRow(ctx, `SELECT
		(SELECT count(*) FROM escrow.payments WHERE match_status = 'unmatched'),
		(SELECT count(*) FROM escrow.anchor_batches WHERE status = 'FAILED'),
		(SELECT count(*) FROM escrow.payouts WHERE status = 'SCHEDULED'),
		(SELECT count(*) FROM escrow.refunds WHERE status = 'REQUESTED'),
		(SELECT count(*) FROM escrow.holdbacks WHERE status = 'HELD' AND release_at < now() - interval '1 hour'),
		(SELECT count(*) FROM escrow.orders WHERE status = 'CLAIM_WINDOW' AND claim_window_ends_at < now() - interval '1 hour'),
		(SELECT count(*) FROM escrow.outbox WHERE published_at IS NULL),
		coalesce((SELECT extract(epoch FROM now() - min(e.created_at)) FROM escrow.order_events e
			WHERE NOT EXISTS (SELECT 1 FROM escrow.anchor_leaves l JOIN escrow.anchor_batches b ON b.id = l.batch_id
				WHERE l.event_id = e.id AND b.status = 'ANCHORED')), 0)::float8,
		coalesce((SELECT extract(epoch FROM now() - min(created_at)) FROM escrow.payouts WHERE status = 'SCHEDULED'), 0)::float8,
		coalesce((SELECT extract(epoch FROM now() - min(created_at)) FROM escrow.refunds WHERE status = 'REQUESTED'), 0)::float8`).
		Scan(&st.Unmatched, &st.AnchorFailed, &st.PayoutsScheduled, &st.RefundsRequested,
			&st.HoldbacksOverdue, &st.ClaimWindowOverdue, &st.OutboxBacklog, &st.AnchorLag, &st.PayoutOldest, &st.RefundOldest)
	if err != nil {
		return st, fmt.Errorf("Store.OpsStats: %w", err)
	}
	return st, nil
}
