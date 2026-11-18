package usecase

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math/big"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/queue"
	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/repository"
)

// Routing keys consumed from dispute-service enforcement (ADR-006 Phase 6).
const (
	TopicViolationEnforced = "violation.enforced"
	TopicViolationClosed   = "violation.closed"
	TopicViolationRestored = "violation.restored"
	TopicSellerRiskRaised  = "seller.risk_tier_raised"
)

// violationEnforced is the part of dispute-service's case message escrow needs.
type violationEnforced struct {
	CaseID   string `json:"case_id"`
	CaseNo   string `json:"case_no"`
	AssetID  string `json:"asset_id"`
	SellerID string `json:"seller_id"`
	Reason   string `json:"reason"` // the confirmed claim type
}

// ApplyViolationEnforced reaches the orders of an asset removed for a
// confirmed violation, in one transaction:
//   - inside the claim window → DISPUTED + escrow.disputed carrying
//     parent_case_id; dispute-service decides it favor_buyer by rule R7 and
//     the refund follows the normal dispute.resolved path (after that
//     system dispute's own appeal window).
//   - COMPLETED with the holdback still HELD → the holdback is pinned
//     (never released) until the violation's appeal window ends; the
//     clawback itself happens on violation.closed (D6, CP6).
//
// violation_actions makes redelivery a no-op per (case, order).
func (u *SettleUsecase) ApplyViolationEnforced(ctx context.Context, payload []byte) error {
	const op = "SettleUsecase.ApplyViolationEnforced"
	var e violationEnforced
	if err := json.Unmarshal(payload, &e); err != nil {
		return fmt.Errorf("%s: %w: bad payload", op, queue.ErrPermanent)
	}
	caseID, err1 := uuid.Parse(e.CaseID)
	assetID, err2 := uuid.Parse(e.AssetID)
	if err1 != nil || err2 != nil || e.CaseNo == "" || e.Reason == "" {
		return fmt.Errorf("%s: %w: bad case or asset", op, queue.ErrPermanent)
	}
	now := u.now()
	err := u.store.InTx(ctx, func(tx *repository.Tx) error {
		orders, err := tx.OrdersForViolation(ctx, assetID)
		if err != nil {
			return err
		}
		for _, o := range orders {
			if o.Status == entity.StatusClaimWindow {
				err = u.violationDispute(ctx, tx, o, caseID, e, now)
			} else {
				err = pinHoldback(ctx, tx, o, caseID)
			}
			if err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return fmt.Errorf("%s: case %s: %w", op, e.CaseNo, err)
	}
	return nil
}

func (u *SettleUsecase) violationDispute(ctx context.Context, tx *repository.Tx, o *entity.Order, caseID uuid.UUID, e violationEnforced, now time.Time) error {
	ok, err := tx.RecordViolationAction(ctx, caseID, o.ID, "disputed")
	if err != nil || !ok {
		return err
	}
	o.DisputeReason = "Asset removed for a confirmed violation (" + e.CaseNo + ")"
	if err := transition(ctx, tx, o, entity.StatusDisputed, entity.ActorDisputeService, nil, now); err != nil {
		return err
	}
	return enqueue(ctx, tx, TopicEscrowDisputed, escrowDisputed{orderEvent: newOrderEvent(o, now),
		Reason: o.DisputeReason, Category: e.Reason, ParentCaseID: e.CaseID})
}

// pinHoldback marks a COMPLETED order's still-HELD holdback for clawback
// (spec 06 Phase 6): a released holdback means the seller was paid in full
// and recovery is an off-platform matter.
func pinHoldback(ctx context.Context, tx *repository.Tx, o *entity.Order, caseID uuid.UUID) error {
	h, err := tx.LockHoldback(ctx, o.ID)
	if errors.Is(err, repository.ErrNotFound) {
		return nil
	}
	if err != nil || h.Status != "HELD" {
		return err
	}
	_, err = tx.RecordViolationAction(ctx, caseID, o.ID, "clawback_pending")
	return err
}

// violationClosed is dispute-service's violation.closed.
type violationClosed struct {
	CaseID string `json:"case_id"`
	CaseNo string `json:"case_no"`
}

// ApplyViolationClosed claws back the holdbacks the case pinned, now that its
// appeal window ended: what the payment can still refund (capped at the
// order), from the holdback first, the reserve fund for the rest. Idempotent:
// only clawback_pending rows are acted on.
func (u *SettleUsecase) ApplyViolationClosed(ctx context.Context, payload []byte) error {
	const op = "SettleUsecase.ApplyViolationClosed"
	var e violationClosed
	if err := json.Unmarshal(payload, &e); err != nil {
		return fmt.Errorf("%s: %w: bad payload", op, queue.ErrPermanent)
	}
	caseID, err := uuid.Parse(e.CaseID)
	if err != nil {
		return fmt.Errorf("%s: %w: bad case id", op, queue.ErrPermanent)
	}
	err = u.store.InTx(ctx, func(tx *repository.Tx) error {
		ids, err := tx.PendingClawbacks(ctx, caseID)
		if err != nil {
			return err
		}
		for _, id := range ids {
			o, err := tx.LockOrder(ctx, id)
			if err != nil {
				return err
			}
			action, err := violationClawback(ctx, tx, o)
			if err != nil {
				return err
			}
			if err := tx.FinishClawback(ctx, caseID, id, action); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return fmt.Errorf("%s: case %s: %w", op, e.CaseNo, err)
	}
	return nil
}

func violationClawback(ctx context.Context, tx *repository.Tx, o *entity.Order) (string, error) {
	h, err := tx.LockHoldback(ctx, o.ID)
	if errors.Is(err, repository.ErrNotFound) || (err == nil && (o.Status != entity.StatusCompleted || h.Status != "HELD")) {
		return "clawback_skipped", nil // an admin clawed it back meanwhile
	}
	if err != nil {
		return "", err
	}
	paymentID, err := tx.FundingPayment(ctx, o.ID)
	if err != nil {
		return "", err
	}
	left, err := tx.RefundableLeft(ctx, paymentID)
	if err != nil {
		return "", err
	}
	amount := new(big.Int).Set(o.Amount)
	if amount.Cmp(left) > 0 {
		amount = left
	}
	if amount.Sign() <= 0 {
		return "clawback_skipped", nil
	}
	if _, err := clawback(ctx, tx, o, paymentID, amount, "clawback"); err != nil {
		return "", err
	}
	return "clawed_back", nil
}

// violationRestored is dispute-service's violation.restored: the violation
// was overturned on appeal (ADR-006 Phase 8).
type violationRestored struct {
	CaseID     string `json:"case_id"`
	CaseNo     string `json:"case_no"`
	SellerID   string `json:"seller_id"`
	SellerTier *int   `json:"seller_tier"`
}

// ApplyViolationRestored releases the holdbacks the case pinned (nothing is
// clawed back) and sets the seller's tier to what their remaining strikes
// warrant. Idempotent: pinned rows are released once, the tier is a value.
func (u *SettleUsecase) ApplyViolationRestored(ctx context.Context, payload []byte) error {
	const op = "SettleUsecase.ApplyViolationRestored"
	var e violationRestored
	if err := json.Unmarshal(payload, &e); err != nil {
		return fmt.Errorf("%s: %w: bad payload", op, queue.ErrPermanent)
	}
	caseID, err1 := uuid.Parse(e.CaseID)
	sellerID, err2 := uuid.Parse(e.SellerID)
	if err1 != nil || err2 != nil || e.SellerTier == nil || *e.SellerTier < 0 || *e.SellerTier > 10 {
		return fmt.Errorf("%s: %w: bad case, seller or tier", op, queue.ErrPermanent)
	}
	err := u.store.InTx(ctx, func(tx *repository.Tx) error {
		if _, err := tx.ReleasePinned(ctx, caseID); err != nil {
			return err
		}
		return tx.SetSellerRisk(ctx, sellerID, *e.SellerTier, caseID)
	})
	if err != nil {
		return fmt.Errorf("%s: case %s: %w", op, e.CaseNo, err)
	}
	return nil
}

// sellerRiskRaised is dispute-service's seller.risk_tier_raised.
type sellerRiskRaised struct {
	SellerID string `json:"seller_id"`
	Tier     int    `json:"tier"`
	CaseID   string `json:"case_id"`
}

// ApplySellerRisk records the seller's risk tier; new orders from a seller
// with tier > 0 keep RiskHoldbackBps back (M05 D5b). Raising is idempotent.
func (u *OrderUsecase) ApplySellerRisk(ctx context.Context, payload []byte) error {
	const op = "OrderUsecase.ApplySellerRisk"
	var e sellerRiskRaised
	if err := json.Unmarshal(payload, &e); err != nil {
		return fmt.Errorf("%s: %w: bad payload", op, queue.ErrPermanent)
	}
	sellerID, err := uuid.Parse(e.SellerID)
	if err != nil || e.Tier < 1 || e.Tier > 10 {
		return fmt.Errorf("%s: %w: bad seller or tier", op, queue.ErrPermanent)
	}
	var caseID *uuid.UUID
	if id, err := uuid.Parse(e.CaseID); err == nil {
		caseID = &id
	}
	if err := u.store.RaiseSellerRisk(ctx, sellerID, e.Tier, caseID); err != nil {
		return fmt.Errorf("%s: %w", op, err)
	}
	return nil
}
