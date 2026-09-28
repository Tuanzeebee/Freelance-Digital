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

// Routing keys published when an escrow settles.
const (
	TopicEscrowCompleted = "escrow.completed"
	TopicEscrowDisputed  = "escrow.disputed"
)

// Dispute outcomes accepted by Resolve (P12: split is left to M06).
const (
	OutcomeFavorBuyer  = "favor_buyer"
	OutcomeFavorSeller = "favor_seller"
)

// ErrClaimWindowClosed: a dispute arrived after claim_window_ends_at.
var ErrClaimWindowClosed = errors.New("the claim window has closed")

// SettleUsecase ends an escrow: buyer confirmation, claim-window expiry,
// or a dispute decision (spec §6.1 step 5–6, §6.5).
type SettleUsecase struct {
	store      *repository.Store
	reserveBps int64
	now        func() time.Time
}

// NewSettleUsecase returns a SettleUsecase.
func NewSettleUsecase(store *repository.Store, reserveBps int64) *SettleUsecase {
	return &SettleUsecase{store: store, reserveBps: reserveBps, now: time.Now}
}

// Confirm is the buyer releasing the escrow early ("Đã nhận, đúng mô tả").
func (u *SettleUsecase) Confirm(ctx context.Context, buyer Viewer, id uuid.UUID) (*entity.Order, error) {
	return u.onOrder(ctx, id, func(tx *repository.Tx, o *entity.Order) error {
		if o.BuyerID != buyer.AccountID {
			return ErrNotFound
		}
		if o.Status != entity.StatusClaimWindow {
			return ErrInvalidState
		}
		return u.complete(ctx, tx, o, entity.ActorBuyer)
	})
}

// Dispute freezes the escrow while the claim window is open; auto-complete
// skips DISPUTED orders until an admin (later M06) resolves them.
func (u *SettleUsecase) Dispute(ctx context.Context, buyer Viewer, id uuid.UUID, reason string) (*entity.Order, error) {
	reason = strings.TrimSpace(reason)
	if n := len([]rune(reason)); n < 10 || n > 2000 {
		return nil, fmt.Errorf("%w: reason must be 10–2000 characters", ErrValidation)
	}
	return u.onOrder(ctx, id, func(tx *repository.Tx, o *entity.Order) error {
		if o.BuyerID != buyer.AccountID {
			return ErrNotFound
		}
		if o.Status != entity.StatusClaimWindow {
			return ErrInvalidState
		}
		now := u.now()
		if !now.Before(*o.ClaimWindowEndsAt) {
			return ErrClaimWindowClosed
		}
		o.DisputeReason = reason
		if err := transition(ctx, tx, o, entity.StatusDisputed, entity.ActorBuyer, nil, now); err != nil {
			return err
		}
		return enqueue(ctx, tx, TopicEscrowDisputed, newOrderEvent(o, now))
	})
}

// Resolve applies an admin decision on a DISPUTED order: favor_seller
// completes it, favor_buyer queues a full refund to the source payment.
func (u *SettleUsecase) Resolve(ctx context.Context, admin Viewer, id uuid.UUID, outcome string) (*entity.Order, error) {
	if !admin.Admin {
		return nil, ErrForbidden
	}
	if outcome != OutcomeFavorBuyer && outcome != OutcomeFavorSeller {
		return nil, fmt.Errorf("%w: outcome must be %q or %q", ErrValidation, OutcomeFavorBuyer, OutcomeFavorSeller)
	}
	return u.onOrder(ctx, id, func(tx *repository.Tx, o *entity.Order) error {
		if o.Status != entity.StatusDisputed {
			return ErrInvalidState
		}
		if outcome == OutcomeFavorSeller {
			return u.complete(ctx, tx, o, entity.ActorAdmin)
		}
		now := u.now()
		if err := transition(ctx, tx, o, entity.StatusRefundPending, entity.ActorAdmin, nil, now); err != nil {
			return err
		}
		paymentID, err := tx.FundingPayment(ctx, o.ID)
		if err != nil {
			return err
		}
		entries, err := ledgerTxn(&o.ID, o.Currency, debit(entity.AccountEscrowLiability, o.Amount),
			credit(entity.AccountBuyerRefundable, o.Amount))
		if err != nil {
			return err
		}
		if err := tx.PostLedger(ctx, entries); err != nil {
			return err
		}
		return tx.InsertRefund(ctx, &o.ID, paymentID, o.Currency, o.Amount, "dispute_buyer")
	})
}

// AutoCompleteDue completes orders whose claim window ended without a
// dispute (escrow-worker). The row lock + status re-check make concurrent
// workers safe: exactly one completes each order (spec test 21).
func (u *SettleUsecase) AutoCompleteDue(ctx context.Context) (int, error) {
	now := u.now()
	ids, err := u.store.DueClaimWindows(ctx, now, 100)
	if err != nil {
		return 0, fmt.Errorf("SettleUsecase.AutoCompleteDue: %w", err)
	}
	n := 0
	for _, id := range ids {
		done := false
		err := u.store.InTx(ctx, func(tx *repository.Tx) error {
			o, err := tx.LockOrder(ctx, id)
			if err != nil {
				return err
			}
			if o.Status != entity.StatusClaimWindow || o.ClaimWindowEndsAt.After(now) {
				return nil // confirmed, disputed or completed meanwhile
			}
			done = true
			return u.complete(ctx, tx, o, entity.ActorSystem)
		})
		if err != nil {
			return n, fmt.Errorf("SettleUsecase.AutoCompleteDue %s: %w", id, err)
		}
		if done {
			n++
		}
	}
	return n, nil
}

// complete releases the escrow on the ledger, schedules the seller payout and
// holdback, and announces it. The money split was snapshotted at creation.
func (u *SettleUsecase) complete(ctx context.Context, tx *repository.Tx, o *entity.Order, actor entity.Actor) error {
	now := u.now().UTC().Truncate(time.Microsecond)
	o.CompletedAt = &now
	if err := transition(ctx, tx, o, entity.StatusCompleted, actor, nil, now); err != nil {
		return err
	}
	payout := new(big.Int).Sub(o.SellerNet, o.HoldbackAmount)
	reserve := bpsOf(o.PlatformFee, u.reserveBps)
	entries, err := ledgerTxn(&o.ID, o.Currency,
		debit(entity.AccountEscrowLiability, o.Amount),
		credit(entity.AccountPlatformRevenue, o.PlatformFee),
		credit(entity.AccountSellerPayable, payout),
		credit(entity.AccountHoldbackLiability, o.HoldbackAmount),
		// reserve fund against late chargebacks / claims (spec §6.4)
		debit(entity.AccountPlatformRevenue, reserve),
		credit(entity.AccountReserveFund, reserve))
	if err != nil {
		return err
	}
	if err := tx.PostLedger(ctx, entries); err != nil {
		return err
	}
	// Money out (Phase 5): the payout waits for an admin to execute it, the
	// holdback for its release date (or a clawback).
	if payout.Sign() > 0 {
		if err := tx.InsertPayout(ctx, &entity.Payout{ID: uuid.New(), OrderID: o.ID, Kind: entity.PayoutMain,
			SellerID: o.SellerID, Currency: o.Currency, Amount: payout, CreatedAt: now}); err != nil {
			return err
		}
	}
	if o.HoldbackAmount.Sign() > 0 {
		if err := tx.InsertHoldback(ctx, &entity.Holdback{OrderID: o.ID, Currency: o.Currency, Amount: o.HoldbackAmount,
			ReleaseAt: now.Add(time.Duration(o.HoldbackDays) * 24 * time.Hour)}); err != nil {
			return err
		}
	}
	return enqueue(ctx, tx, TopicEscrowCompleted, escrowCompleted{
		EventID: uuid.NewString(), SchemaVersion: eventSchemaVersion, EscrowID: o.ID.String(),
		BuyerID: o.BuyerID.String(), SellerID: o.SellerID.String(), AssetID: o.AssetID.String(),
		PaymentRail: string(o.Rail), Currency: string(o.Currency), Amount: o.Amount.String(), CompletedAt: now})
}

// escrowCompleted is the M02 §12 / M03 §16 contract (user-service opens the
// review gate on escrow_id). amount is a decimal string in `currency`.
type escrowCompleted struct {
	EventID       string    `json:"event_id"`
	SchemaVersion int       `json:"schema_version"`
	EscrowID      string    `json:"escrow_id"`
	BuyerID       string    `json:"buyer_id"`
	SellerID      string    `json:"seller_id"`
	AssetID       string    `json:"asset_id"`
	JobID         *string   `json:"job_id"`
	PaymentRail   string    `json:"payment_rail"`
	Currency      string    `json:"currency"`
	Amount        string    `json:"amount"`
	CompletedAt   time.Time `json:"completed_at"`
}

// onOrder runs fn on a locked order and returns it after commit.
func (u *SettleUsecase) onOrder(ctx context.Context, id uuid.UUID, fn func(*repository.Tx, *entity.Order) error) (*entity.Order, error) {
	var out *entity.Order
	err := u.store.InTx(ctx, func(tx *repository.Tx) error {
		o, err := tx.LockOrder(ctx, id)
		if errors.Is(err, repository.ErrNotFound) {
			return ErrNotFound
		}
		if err != nil {
			return err
		}
		if err := fn(tx, o); err != nil {
			return err
		}
		out = o
		return nil
	})
	if err != nil {
		return nil, fmt.Errorf("SettleUsecase: %w", err)
	}
	return out, nil
}
