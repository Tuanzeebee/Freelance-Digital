package usecase

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/queue"
	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/repository"
)

// Routing keys billing-service publishes about payments and plans.
const (
	TopicSubscriptionActivated = "billing.subscription.activated"
	TopicPaymentMismatch       = "billing.payment_mismatch"
)

// PaymentReceived is an authenticated incoming payment for a plan invoice
// (escrow-service's billing.payment.received, or a Stripe event in Part C).
type PaymentReceived struct {
	Provider    string    `json:"provider"`
	TxnID       string    `json:"txn_id"`
	PaymentCode string    `json:"payment_code"`
	AmountVND   int64     `json:"amount_vnd"`
	ReceivedAt  time.Time `json:"received_at"`
	// Set by Stripe events only: the invoice is known by id, and the Stripe subscription that paid.
	InvoiceID            *uuid.UUID `json:"-"`
	StripeSubscriptionID string     `json:"-"`
}

// HandlePaymentReceived is the consumer of billing.payment.received.
func (u *SubscriptionUsecase) HandlePaymentReceived(ctx context.Context, body []byte) error {
	var p PaymentReceived
	if err := json.Unmarshal(body, &p); err != nil {
		return fmt.Errorf("SubscriptionUsecase.HandlePaymentReceived: %v: %w", err, queue.ErrPermanent)
	}
	if p.TxnID == "" || p.Provider == "" || !ValidPaymentCode(p.PaymentCode) || p.AmountVND <= 0 {
		return fmt.Errorf("SubscriptionUsecase.HandlePaymentReceived: incomplete payment: %w", queue.ErrPermanent)
	}
	if p.ReceivedAt.IsZero() {
		p.ReceivedAt = u.now()
	}
	return u.ApplyPayment(ctx, p)
}

// ApplyPayment applies one payment exactly once (ADR-048 §5). A redelivered (provider, txn) does
// nothing. A payment that matches no payable invoice, the wrong amount, or a purchase the current
// plan no longer allows is recorded as payment_mismatch for the admin queue and changes nothing.
// Otherwise it activates, renews or upgrades the plan and resets or tops up the credit wallet.
func (u *SubscriptionUsecase) ApplyPayment(ctx context.Context, p PaymentReceived) error {
	at := p.ReceivedAt.UTC().Truncate(time.Microsecond)
	err := u.store.InTx(ctx, func(tx *repository.Tx) error {
		var inv *entity.Invoice
		var err error
		if p.InvoiceID != nil {
			inv, err = tx.LockInvoiceByID(ctx, *p.InvoiceID)
		} else {
			inv, err = tx.LockInvoiceByCode(ctx, p.PaymentCode)
		}
		if err != nil && !errors.Is(err, repository.ErrNotFound) {
			return err
		}
		amount := p.AmountVND
		rec := repository.SubTx{Kind: "payment_received", Provider: p.Provider, ProviderTxnID: p.TxnID,
			AmountVND: &amount, Actor: "provider_webhook"}
		if inv != nil {
			rec.AccountID, rec.InvoiceID = &inv.AccountID, &inv.ID
		}
		first, err := tx.InsertSubTx(ctx, rec)
		if err != nil || !first {
			return err // a redelivery: already processed
		}
		if inv == nil {
			return mismatch(ctx, tx, nil, p, "no invoice for payment code")
		}
		acct, err := tx.LockAccount(ctx, inv.AccountID)
		if err != nil {
			return err
		}
		live, err := tx.LockLiveSubscription(ctx, inv.AccountID)
		if err != nil {
			return err
		}
		switch {
		case inv.Status != entity.InvoiceOpen && inv.Status != entity.InvoiceExpired:
			return mismatch(ctx, tx, inv, p, "invoice is "+inv.Status)
		case p.AmountVND != inv.AmountVND:
			return mismatch(ctx, tx, inv, p, "amount differs from the invoice")
		// The intro price is once per account; an older intro invoice left expired must not buy it again.
		case inv.IsIntro && acct.IntroUsedAt != nil:
			return mismatch(ctx, tx, inv, p, "intro price already used")
		case live != nil && !kindAllowed(inv.Kind, inv.PlanCode, live):
			return mismatch(ctx, tx, inv, p, "purchase no longer matches the plan")
		}
		stripeSub := "" // a VietQR payment takes the plan off Stripe
		if inv.Rail == entity.RailStripe {
			stripeSub = p.StripeSubscriptionID
			if stripeSub == "" && live != nil {
				stripeSub = live.StripeSubscriptionID
			}
		}
		return u.activate(ctx, tx, inv, live, stripeSub, at)
	})
	if err != nil {
		return fmt.Errorf("SubscriptionUsecase.ApplyPayment: %w", err)
	}
	return nil
}

// activate applies a payable invoice. Without a live plan any kind starts a new subscription now
// (a renewal or upgrade paid after the plan expired still bought a period).
func (u *SubscriptionUsecase) activate(ctx context.Context, tx *repository.Tx, inv *entity.Invoice,
	live *entity.Subscription, stripeSub string, at time.Time) error {
	plan, err := tx.Plan(ctx, inv.PlanCode)
	if err != nil {
		return err
	}
	days := plan.PeriodDays
	hist := repository.SubTx{AccountID: &inv.AccountID, InvoiceID: &inv.ID, PlanTo: plan.Code, Actor: "system"}
	var subID uuid.UUID
	var start time.Time
	switch {
	case live == nil:
		subID, start = uuid.New(), at
		if err := tx.InsertSubscription(ctx, entity.Subscription{ID: subID, AccountID: inv.AccountID, PlanCode: plan.Code,
			Rail: inv.Rail, CurrentPeriodStart: start, CurrentPeriodEnd: start.AddDate(0, 0, days),
			StripeSubscriptionID: stripeSub, Renew: true}); err != nil {
			return err
		}
		hist.Kind, hist.PlanFrom = "activated", entity.PlanFree
		if err := resetWallet(ctx, tx, inv.AccountID, plan, start, start.AddDate(0, 0, days)); err != nil {
			return err
		}
	case inv.Kind == entity.InvoiceRenewal:
		// A renewal paid during the period or its grace continues from the old end: no day is lost.
		subID, start = live.ID, live.CurrentPeriodEnd
		if err := tx.StartPeriod(ctx, subID, plan.Code, inv.Rail, stripeSub, start, start.AddDate(0, 0, days)); err != nil {
			return err
		}
		hist.Kind, hist.PlanFrom = "renewed", live.PlanCode
		if err := resetWallet(ctx, tx, inv.AccountID, plan, start, start.AddDate(0, 0, days)); err != nil {
			return err
		}
	default: // upgrade plus -> pro (D11): a new Pro period starts now, credits topped up by the difference
		subID, start = live.ID, at
		if err := tx.StartPeriod(ctx, subID, plan.Code, inv.Rail, stripeSub, start, start.AddDate(0, 0, days)); err != nil {
			return err
		}
		hist.Kind, hist.PlanFrom = "upgraded", live.PlanCode
		from, err := tx.Plan(ctx, live.PlanCode)
		if err != nil {
			return err
		}
		diff := plan.PeriodCredits - from.PeriodCredits
		if err := tx.AddCredits(ctx, inv.AccountID, diff, start, start.AddDate(0, 0, days)); err != nil {
			return err
		}
		if err := tx.InsertCreditTx(ctx, inv.AccountID, "grant", diff, nil, "upgrade_diff"); err != nil {
			return err
		}
	}
	if err := tx.MarkInvoicePaid(ctx, inv.ID, subID, at); err != nil {
		return err
	}
	if inv.IsIntro {
		if err := tx.SetIntroUsed(ctx, inv.AccountID, at); err != nil {
			return err
		}
	}
	hist.SubscriptionID = &subID
	if _, err := tx.InsertSubTx(ctx, hist); err != nil {
		return err
	}
	payload, err := json.Marshal(map[string]any{"account_id": inv.AccountID, "plan": plan.Code, "kind": hist.Kind,
		"period_end": start.AddDate(0, 0, days)})
	if err != nil {
		return fmt.Errorf("activate: %w", err)
	}
	if err := tx.Enqueue(ctx, queue.ExchangePlatformEvents, TopicSubscriptionActivated, payload); err != nil {
		return err
	}
	return publishEntitlement(ctx, tx, inv.AccountID)
}

// resetWallet expires the unspent balance and grants the plan's credits for [start, end) (D5, D6).
func resetWallet(ctx context.Context, tx *repository.Tx, account uuid.UUID, plan entity.Plan, start, end time.Time) error {
	w, err := tx.LockWallet(ctx, account)
	if err != nil {
		return err
	}
	if w.Balance > 0 {
		if err := tx.InsertCreditTx(ctx, account, "expire", -w.Balance, nil, "plan_change"); err != nil {
			return err
		}
	}
	if err := tx.ResetWallet(ctx, account, plan.PeriodCredits, start, end); err != nil {
		return err
	}
	return tx.InsertCreditTx(ctx, account, "grant", plan.PeriodCredits, nil, plan.Code+"_period")
}

// mismatch records a payment billing could not apply and tells the admin queue. inv may be nil.
func mismatch(ctx context.Context, tx *repository.Tx, inv *entity.Invoice, p PaymentReceived, why string) error {
	amount := p.AmountVND
	rec := repository.SubTx{Kind: "payment_mismatch", Provider: p.Provider, ProviderTxnID: p.TxnID, AmountVND: &amount,
		Actor: "system", Note: why}
	ev := map[string]any{"provider": p.Provider, "txn_id": p.TxnID, "amount_vnd": p.AmountVND, "reason": why}
	if inv != nil {
		rec.AccountID, rec.InvoiceID = &inv.AccountID, &inv.ID
		ev["account_id"], ev["invoice_id"] = inv.AccountID, inv.ID
	}
	if _, err := tx.InsertSubTx(ctx, rec); err != nil {
		return err
	}
	payload, err := json.Marshal(ev)
	if err != nil {
		return fmt.Errorf("mismatch: %w", err)
	}
	return tx.Enqueue(ctx, queue.ExchangePlatformEvents, TopicPaymentMismatch, payload)
}
