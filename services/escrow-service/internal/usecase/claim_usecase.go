package usecase

import (
	"context"
	"errors"
	"fmt"
	"math/big"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/repository"
)

// DefaultClaimDays is POST_RELEASE_CLAIM_DAYS when unset. DECISION-Q7 (ADR-038 D8).
const DefaultClaimDays = 14

// TopicEscrowClaimOpened opens a post_release case in dispute-service (ADR-053).
const TopicEscrowClaimOpened = "escrow.claim_opened"

// Why a post-release claim cannot be opened (order view, ADR-053/054).
const (
	ClaimBlockedRail       = "RAIL"        // nothing on this rail can pay a refund
	ClaimBlockedExpired    = "EXPIRED"     // past POST_RELEASE_CLAIM_DAYS
	ClaimBlockedNoHoldback = "NO_HOLDBACK" // the holdback is gone or held for a violation
)

// KindPostRelease is the dispute case kind of a post-release claim.
const KindPostRelease = "post_release"

// ClaimInput is what the buyer sends with a post-release claim.
type ClaimInput struct {
	Category        string
	Reason          string
	RequestedAmount *big.Int
}

// escrowClaimOpened is escrow.claim_opened: the order snapshot, what the buyer
// asks for and the ceiling (the holdback left when the claim opened).
type escrowClaimOpened struct {
	orderEvent
	RequestedAmount string `json:"requested_amount"`
	MaxAmount       string `json:"max_amount"`
	Category        string `json:"category"`
	Reason          string `json:"reason"`
}

// inClaimDays: a COMPLETED order still inside the post-release claim period.
func (u *SettleUsecase) inClaimDays(o *entity.Order, now time.Time) bool {
	return o.Status == entity.StatusCompleted && o.CompletedAt != nil &&
		now.Before(o.CompletedAt.AddDate(0, 0, u.claimDays))
}

// OpenClaim is a buyer reporting a problem after the order COMPLETED (ADR-053,
// 01_DESIGN §8). Refunds come only from the holdback, so the claim needs one
// still held, and it holds that holdback until the case ends.
func (u *SettleUsecase) OpenClaim(ctx context.Context, buyer Viewer, id uuid.UUID, in ClaimInput) (*entity.Order, error) {
	reason := strings.TrimSpace(in.Reason)
	switch n := len([]rune(reason)); {
	case n < 10 || n > 2000:
		return nil, fmt.Errorf("%w: reason must be 10–2000 characters", ErrValidation)
	case !disputeCategories[in.Category]:
		return nil, fmt.Errorf("%w: unknown category", ErrValidation)
	case in.RequestedAmount == nil || in.RequestedAmount.Sign() <= 0:
		return nil, fmt.Errorf("%w: requested_amount must be a positive integer", ErrValidation)
	}
	o, err := u.onOrder(ctx, id, func(tx *repository.Tx, o *entity.Order) error {
		if o.BuyerID != buyer.AccountID {
			return ErrNotFound
		}
		if o.Status != entity.StatusCompleted {
			return ErrInvalidState
		}
		if o.Rail != entity.RailFiatQR { // a contract order refunds from ProvaEscrow (ADR-054)
			if _, err := tx.ContractOrderTx(ctx, o.ID); errors.Is(err, repository.ErrNotFound) {
				return ErrInvalidState
			} else if err != nil {
				return err
			}
		}
		now := u.now().UTC().Truncate(time.Microsecond)
		if !u.inClaimDays(o, now) {
			return ErrClaimWindowOver
		}
		h, err := tx.LockHoldback(ctx, o.ID)
		if errors.Is(err, repository.ErrNotFound) {
			return ErrNoHoldback
		}
		if err != nil {
			return err
		}
		pinned, err := tx.HoldbackPinned(ctx, o.ID)
		if err != nil {
			return err
		}
		if h.Status != "HELD" || h.Amount.Sign() == 0 || pinned {
			if _, err := tx.LockClaim(ctx, o.ID); err == nil {
				return ErrAlreadyClaimed // an open claim pins it too
			}
			return ErrNoHoldback
		}
		if in.RequestedAmount.Cmp(h.Amount) > 0 {
			return fmt.Errorf("%w: requested_amount is above the %s still held", ErrValidation, h.Amount)
		}
		err = tx.InsertClaim(ctx, &entity.PostReleaseClaim{OrderID: o.ID, Currency: o.Currency,
			RequestedAmount: in.RequestedAmount, Category: in.Category, Reason: reason,
			Status: entity.ClaimOpen, CreatedAt: now})
		if errors.Is(err, repository.ErrDuplicate) {
			return ErrAlreadyClaimed
		}
		if err != nil {
			return err
		}
		if err := appendNote(ctx, tx, o.ID, entity.ActorBuyer, noteHash(struct {
			Step      string `json:"step"`
			Requested string `json:"requested_amount"`
			Category  string `json:"category"`
		}{"post_release_claim_opened", in.RequestedAmount.String(), in.Category}), now); err != nil {
			return err
		}
		return enqueue(ctx, tx, TopicEscrowClaimOpened, escrowClaimOpened{orderEvent: newOrderEvent(o, now),
			RequestedAmount: in.RequestedAmount.String(), MaxAmount: h.Amount.String(),
			Category: in.Category, Reason: reason})
	})
	if err != nil {
		return nil, fmt.Errorf("SettleUsecase.OpenClaim: %w", err)
	}
	return o, nil
}

// settleClaim applies the end of a post_release case (01_DESIGN §8 step 4).
// favor_buyer with an amount refunds min(amount, holdback left) from the
// holdback only; anything else rejects; an empty outcome is a withdrawal.
// The order stays COMPLETED and the buyer keeps the purchase. A claim no
// longer OPEN means a redelivery: nothing happens.
func (u *SettleUsecase) settleClaim(ctx context.Context, id uuid.UUID, e disputeEvent) error {
	_, err := u.onOrder(ctx, id, func(tx *repository.Tx, o *entity.Order) error {
		c, err := tx.LockClaim(ctx, o.ID)
		if errors.Is(err, repository.ErrNotFound) {
			return ErrInvalidState
		}
		if err != nil {
			return err
		}
		if c.Status != entity.ClaimOpen {
			return nil
		}
		now := u.now().UTC().Truncate(time.Microsecond)
		amount, ok := new(big.Int).SetString(e.Amount, 10)
		if !ok || amount.Sign() < 0 {
			amount = new(big.Int)
		}
		c.ResolvedAt, c.ApprovedAmount = &now, new(big.Int)
		switch {
		case e.Outcome == "":
			c.Status = entity.ClaimWithdrawn
		case e.Outcome == OutcomeFavorBuyer && amount.Sign() > 0:
			h, err := tx.LockHoldback(ctx, o.ID)
			if err != nil {
				return err
			}
			if h.Status == "HELD" && amount.Cmp(h.Amount) > 0 {
				amount.Set(h.Amount)
			}
			if h.Status != "HELD" || amount.Sign() == 0 {
				c.Status = entity.ClaimRejected // nothing left to pay from (cannot happen while the claim pins it)
				break
			}
			paymentID, err := tx.FundingPayment(ctx, o.ID)
			if err != nil {
				return err
			}
			if _, err := clawback(ctx, tx, o, paymentID, amount, "post_release_claim"); err != nil {
				return err
			}
			c.Status, c.ApprovedAmount = entity.ClaimUpheld, amount
		default:
			c.Status = entity.ClaimRejected
		}
		if err := tx.SaveClaim(ctx, c); err != nil {
			return err
		}
		return appendNote(ctx, tx, o.ID, entity.ActorDisputeService, noteHash(struct {
			Step     string `json:"step"`
			CaseID   string `json:"case_id"`
			Status   string `json:"status"`
			Approved string `json:"approved_amount"`
		}{"post_release_claim_closed", e.CaseID, c.Status, c.ApprovedAmount.String()}), now)
	})
	return err
}
