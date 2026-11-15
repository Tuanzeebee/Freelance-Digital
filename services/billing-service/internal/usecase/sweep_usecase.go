package usecase

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/queue"
	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/repository"
)

// Routing keys of the plan lifecycle (ADR-048 §5).
const (
	TopicRenewalDue          = "billing.renewal_due"
	TopicSubscriptionExpired = "billing.subscription.expired"
)

// GraceDays is how long a plan stays usable after its period ends unpaid (D10).
const GraceDays = 3

var (
	ErrNoLivePlan      = errors.New("no active plan")
	ErrAlreadyResolved = errors.New("mismatch already resolved")
)

const sweepBatch = 100

// Sweep runs the time-driven lifecycle once: expire unpaid invoices, send renewal reminders,
// move ended periods into grace and ended graces to Free. Safe to run on several pods at once.
func (u *SubscriptionUsecase) Sweep(ctx context.Context, now time.Time) error {
	now = now.UTC().Truncate(time.Microsecond)
	if err := u.store.InTx(ctx, func(tx *repository.Tx) error { return tx.ExpireInvoices(ctx, now) }); err != nil {
		return fmt.Errorf("SubscriptionUsecase.Sweep: %w", err)
	}
	for _, step := range []struct {
		due repository.Due
		fn  func(context.Context, *repository.Tx, entity.Subscription, time.Time) error
	}{{repository.DueReminder, remind}, {repository.DueGrace, startGrace}, {repository.DueExpiry, expire}} {
		for {
			n := 0
			err := u.store.InTx(ctx, func(tx *repository.Tx) error {
				subs, err := tx.DueSubscriptions(ctx, step.due, now, sweepBatch)
				if err != nil {
					return err
				}
				for _, s := range subs {
					if err := step.fn(ctx, tx, s, now); err != nil {
						return err
					}
				}
				n = len(subs)
				return nil
			})
			if err != nil {
				return fmt.Errorf("SubscriptionUsecase.Sweep: %w", err)
			}
			if n < sweepBatch {
				break
			}
		}
	}
	return nil
}

func enqueue(ctx context.Context, tx *repository.Tx, topic string, v map[string]any) error {
	payload, err := json.Marshal(v)
	if err != nil {
		return fmt.Errorf("enqueue %s: %w", topic, err)
	}
	return tx.Enqueue(ctx, queue.ExchangePlatformEvents, topic, payload)
}

func remind(ctx context.Context, tx *repository.Tx, s entity.Subscription, now time.Time) error {
	plan, err := tx.Plan(ctx, s.PlanCode)
	if err != nil {
		return err
	}
	if err := enqueue(ctx, tx, TopicRenewalDue, map[string]any{"account_id": s.AccountID, "plan": s.PlanCode,
		"period_end": s.CurrentPeriodEnd, "amount_vnd": plan.PriceVND}); err != nil {
		return err
	}
	return tx.SetReminded(ctx, s.ID, now)
}

// startGrace keeps the plan (and its limit) for GraceDays more; no entitlement change.
func startGrace(ctx context.Context, tx *repository.Tx, s entity.Subscription, _ time.Time) error {
	ends := s.CurrentPeriodEnd.AddDate(0, 0, GraceDays)
	if err := tx.SetSubStatus(ctx, s.ID, entity.SubGrace, &ends); err != nil {
		return err
	}
	_, err := tx.InsertSubTx(ctx, repository.SubTx{AccountID: &s.AccountID, SubscriptionID: &s.ID,
		Kind: "grace_started", PlanFrom: s.PlanCode, Actor: "system"})
	return err
}

// expire drops the account to Free: Free wallet from now, Free limit. Nothing is deleted (§5).
func expire(ctx context.Context, tx *repository.Tx, s entity.Subscription, now time.Time) error {
	if err := tx.SetSubStatus(ctx, s.ID, entity.SubExpired, nil); err != nil {
		return err
	}
	if _, err := tx.InsertSubTx(ctx, repository.SubTx{AccountID: &s.AccountID, SubscriptionID: &s.ID,
		Kind: "expired", PlanFrom: s.PlanCode, PlanTo: entity.PlanFree, Actor: "system"}); err != nil {
		return err
	}
	free, err := tx.Plan(ctx, entity.PlanFree)
	if err != nil {
		return err
	}
	if err := resetWallet(ctx, tx, s.AccountID, free, now, now.AddDate(0, 0, free.PeriodDays)); err != nil {
		return err
	}
	if err := enqueue(ctx, tx, TopicSubscriptionExpired, map[string]any{"account_id": s.AccountID,
		"plan": s.PlanCode}); err != nil {
		return err
	}
	return publishEntitlement(ctx, tx, s.AccountID)
}

// SetRenew turns the renewal reminder of the caller's plan on or off; unchanged is a no-op.
func (u *SubscriptionUsecase) SetRenew(ctx context.Context, acct uuid.UUID, renew bool) error {
	err := u.store.InTx(ctx, func(tx *repository.Tx) error { return u.setRenew(ctx, tx, acct, renew, "user", "") })
	if err != nil {
		return fmt.Errorf("SubscriptionUsecase.SetRenew: %w", err)
	}
	return nil
}

// setRenew is SetRenew inside tx for actor ("user" or "admin"), with an optional history note.
func (u *SubscriptionUsecase) setRenew(ctx context.Context, tx *repository.Tx, acct uuid.UUID, renew bool, actor, note string) error {
	s, err := tx.LockLiveSubscription(ctx, acct)
	if err != nil {
		return err
	}
	if s == nil {
		return ErrNoLivePlan
	}
	if s.Renew == renew {
		return nil
	}
	if s.Rail == entity.RailStripe && s.StripeSubscriptionID != "" {
		if u.Stripe == nil {
			return ErrRailUnavailable
		}
		if err := u.Stripe.SetCancelAtPeriodEnd(ctx, s.StripeSubscriptionID, !renew); err != nil {
			return fmt.Errorf("%w: %v", ErrProvider, err)
		}
	}
	if err := tx.SetRenew(ctx, s.ID, renew); err != nil {
		return err
	}
	kind := "renew_off"
	if renew {
		kind = "renew_on"
	}
	_, err = tx.InsertSubTx(ctx, repository.SubTx{AccountID: &acct, SubscriptionID: &s.ID, Kind: kind,
		PlanFrom: s.PlanCode, Actor: actor, Note: note})
	return err
}

// HistoryPageSize is the page size of the subscription history.

// History pages the caller's payment and plan history newest first; next is 0 on the last page.
func (u *SubscriptionUsecase) History(ctx context.Context, acct uuid.UUID, q entity.PageQuery) ([]entity.SubscriptionTx, int, error) {
	if err := validPage(q); err != nil {
		return nil, 0, fmt.Errorf("SubscriptionUsecase.History: %w", err)
	}
	items, total, err := u.store.SubTxPage(ctx, acct, q)
	if err != nil {
		return nil, 0, fmt.Errorf("SubscriptionUsecase.History: %w", err)
	}
	return items, total, nil
}

// Mismatches lists unresolved payments for the admin queue, oldest first.
func (u *SubscriptionUsecase) Mismatches(ctx context.Context) ([]entity.SubscriptionTx, error) {
	items, err := u.store.UnresolvedMismatches(ctx, 200)
	if err != nil {
		return nil, fmt.Errorf("SubscriptionUsecase.Mismatches: %w", err)
	}
	return items, nil
}

// ResolveMismatch closes a mismatch with the admin's note (how the money was refunded or applied).
// Billing never moves money itself here: the admin acts at the bank, then records it.
func (u *SubscriptionUsecase) ResolveMismatch(ctx context.Context, admin uuid.UUID, id int64, note string) error {
	note = strings.TrimSpace(note)
	if note == "" || utf8.RuneCountInString(note) > 1000 {
		return fmt.Errorf("SubscriptionUsecase.ResolveMismatch: note is required (max 1000): %w", ErrValidation)
	}
	err := u.store.InTx(ctx, func(tx *repository.Tx) error {
		m, open, err := tx.LockMismatch(ctx, id)
		if err != nil {
			return err
		}
		if !open {
			return ErrAlreadyResolved
		}
		_, err = tx.InsertSubTx(ctx, repository.SubTx{AccountID: m.AccountID, InvoiceID: m.InvoiceID,
			Kind: "mismatch_resolved", Provider: m.Provider, ProviderTxnID: m.ProviderTxnID, AmountVND: m.AmountVND,
			Actor: "admin", Note: "admin " + admin.String() + ": " + note})
		return err
	})
	if err != nil {
		return fmt.Errorf("SubscriptionUsecase.ResolveMismatch: %w", err)
	}
	return nil
}
