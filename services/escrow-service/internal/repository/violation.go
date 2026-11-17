package repository

import (
	"context"
	"errors"
	"fmt"
	"math/big"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/entity"
)

// Module 06 enforcement (ADR-006 Phase 6): the orders of a removed asset and
// the seller's risk tier.

// OrdersForViolation locks the asset's orders a removal can still reach:
// inside the claim window (refund through a system dispute) or completed
// (clawback while the holdback is held).
func (t *Tx) OrdersForViolation(ctx context.Context, assetID uuid.UUID) ([]*entity.Order, error) {
	rows, err := t.tx.Query(ctx, `SELECT `+orderColumns+` FROM escrow.orders
		WHERE asset_id = $1 AND status IN ('CLAIM_WINDOW','COMPLETED') ORDER BY id FOR UPDATE`, assetID)
	if err != nil {
		return nil, fmt.Errorf("Tx.OrdersForViolation: %w", err)
	}
	os, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (*entity.Order, error) { return scanOrder(r) })
	if err != nil {
		return nil, fmt.Errorf("Tx.OrdersForViolation: %w", err)
	}
	return os, nil
}

// RecordViolationAction claims (case, order) for one action; false when the
// order was already handled for this case.
func (t *Tx) RecordViolationAction(ctx context.Context, caseID, orderID uuid.UUID, action string) (bool, error) {
	tag, err := t.tx.Exec(ctx, `INSERT INTO escrow.violation_actions (case_id, order_id, action) VALUES ($1,$2,$3)
		ON CONFLICT DO NOTHING`, caseID, orderID, action)
	if err != nil {
		return false, fmt.Errorf("Tx.RecordViolationAction: %w", err)
	}
	return tag.RowsAffected() == 1, nil
}

// HoldbackPinned: an enforced violation holds this order's holdback until
// its appeal window ends (call with the order locked).
func (t *Tx) HoldbackPinned(ctx context.Context, orderID uuid.UUID) (bool, error) {
	var pinned bool
	// An enforced violation or an open post-release claim (ADR-053) holds it.
	if err := t.tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM escrow.violation_actions
		WHERE order_id = $1 AND action = 'clawback_pending')
		OR EXISTS (SELECT 1 FROM escrow.post_release_claims WHERE order_id = $1 AND status = 'OPEN')`,
		orderID).Scan(&pinned); err != nil {
		return false, fmt.Errorf("Tx.HoldbackPinned: %w", err)
	}
	return pinned, nil
}

// PendingClawbacks locks the orders a violation case pinned, in id order.
func (t *Tx) PendingClawbacks(ctx context.Context, caseID uuid.UUID) ([]uuid.UUID, error) {
	rows, err := t.tx.Query(ctx, `SELECT order_id FROM escrow.violation_actions
		WHERE case_id = $1 AND action = 'clawback_pending' ORDER BY order_id FOR UPDATE`, caseID)
	if err != nil {
		return nil, fmt.Errorf("Tx.PendingClawbacks: %w", err)
	}
	ids, err := pgx.CollectRows(rows, pgx.RowTo[uuid.UUID])
	if err != nil {
		return nil, fmt.Errorf("Tx.PendingClawbacks: %w", err)
	}
	return ids, nil
}

// FinishClawback records how a pinned clawback ended.
func (t *Tx) FinishClawback(ctx context.Context, caseID, orderID uuid.UUID, action string) error {
	if _, err := t.tx.Exec(ctx, `UPDATE escrow.violation_actions SET action = $3
		WHERE case_id = $1 AND order_id = $2 AND action = 'clawback_pending'`, caseID, orderID, action); err != nil {
		return fmt.Errorf("Tx.FinishClawback: %w", err)
	}
	return nil
}

// RefundableLeft is what a payment can still refund (its amount minus
// refunds not FAILED) — the same rule the refunds_within_payment trigger enforces.
func (t *Tx) RefundableLeft(ctx context.Context, paymentID uuid.UUID) (*big.Int, error) {
	var s string
	if err := t.tx.QueryRow(ctx, `SELECT (p.amount - coalesce((SELECT sum(amount) FROM escrow.refunds
			WHERE payment_id = p.id AND status <> 'FAILED'), 0))::text
		FROM escrow.payments p WHERE p.id = $1`, paymentID).Scan(&s); err != nil {
		return nil, fmt.Errorf("Tx.RefundableLeft: %w", err)
	}
	return bigOf(s)
}

// ReleasePinned ends a case's pinned clawbacks without moving money (the
// violation was overturned on appeal).
func (t *Tx) ReleasePinned(ctx context.Context, caseID uuid.UUID) (int, error) {
	tag, err := t.tx.Exec(ctx, `UPDATE escrow.violation_actions SET action = 'clawback_skipped'
		WHERE case_id = $1 AND action = 'clawback_pending'`, caseID)
	if err != nil {
		return 0, fmt.Errorf("Tx.ReleasePinned: %w", err)
	}
	return int(tag.RowsAffected()), nil
}

// SetSellerRisk records a seller's tier as dispute-service recomputed it
// after an appeal (it may go down).
func (t *Tx) SetSellerRisk(ctx context.Context, sellerID uuid.UUID, tier int, caseID uuid.UUID) error {
	if _, err := t.tx.Exec(ctx, `INSERT INTO escrow.seller_risk (seller_id, tier, case_id) VALUES ($1,$2,$3)
		ON CONFLICT (seller_id) DO UPDATE SET tier = excluded.tier, case_id = excluded.case_id, updated_at = now()`,
		sellerID, tier, caseID); err != nil {
		return fmt.Errorf("Tx.SetSellerRisk: %w", err)
	}
	return nil
}

// RaiseSellerRisk records a seller's tier; it never lowers one.
func (s *Store) RaiseSellerRisk(ctx context.Context, sellerID uuid.UUID, tier int, caseID *uuid.UUID) error {
	if _, err := s.pool.Exec(ctx, `INSERT INTO escrow.seller_risk (seller_id, tier, case_id) VALUES ($1,$2,$3)
		ON CONFLICT (seller_id) DO UPDATE SET tier = excluded.tier, case_id = excluded.case_id, updated_at = now()
		WHERE escrow.seller_risk.tier < excluded.tier`, sellerID, tier, caseID); err != nil {
		return fmt.Errorf("Store.RaiseSellerRisk: %w", err)
	}
	return nil
}

// SellerRiskTier is a seller's tier (0 when never raised).
func (s *Store) SellerRiskTier(ctx context.Context, sellerID uuid.UUID) (int, error) {
	var tier int
	err := s.pool.QueryRow(ctx, `SELECT tier FROM escrow.seller_risk WHERE seller_id = $1`, sellerID).Scan(&tier)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, nil
	}
	if err != nil {
		return 0, fmt.Errorf("Store.SellerRiskTier: %w", err)
	}
	return tier, nil
}
