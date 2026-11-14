package usecase

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/stripe/stripe-go/v87"

	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/repository"
)

// ProviderStripe names Stripe in payment history; Stripe event ids are the transaction ids.
const ProviderStripe = "stripe"

// HandleStripeEvent applies a verified Stripe event (ADR-048 §5). Every handler is idempotent:
// Stripe redelivers events, and payments dedupe on the event id. Other event types are ignored.
func (u *SubscriptionUsecase) HandleStripeEvent(ctx context.Context, ev stripe.Event) error {
	at := time.Unix(ev.Created, 0).UTC()
	var err error
	switch ev.Type {
	case "checkout.session.completed":
		err = u.stripeSessionCompleted(ctx, ev, at)
	case "invoice.paid":
		err = u.stripeInvoicePaid(ctx, ev, at)
	case "invoice.payment_failed":
		err = u.stripePaymentFailed(ctx, ev)
	case "customer.subscription.deleted":
		err = u.stripeSubscriptionDeleted(ctx, ev)
	}
	if err != nil {
		return fmt.Errorf("SubscriptionUsecase.HandleStripeEvent %s: %w", ev.Type, err)
	}
	return nil
}

func (u *SubscriptionUsecase) stripeSessionCompleted(ctx context.Context, ev stripe.Event, at time.Time) error {
	var s stripe.CheckoutSession
	if err := json.Unmarshal(ev.Data.Raw, &s); err != nil {
		return err
	}
	id, err := uuid.Parse(s.ClientReferenceID)
	if err != nil || s.PaymentStatus != stripe.CheckoutSessionPaymentStatusPaid {
		return nil // not one of our sessions, or not paid yet
	}
	sub := ""
	if s.Subscription != nil {
		sub = s.Subscription.ID
	}
	return u.ApplyPayment(ctx, PaymentReceived{Provider: ProviderStripe, TxnID: ev.ID, InvoiceID: &id,
		AmountVND: s.AmountTotal, ReceivedAt: at, StripeSubscriptionID: sub})
}

// upgradeInvoice links an open Stripe upgrade invoice named in the subscription metadata to the
// Stripe invoice in, or returns nil when there is no such invoice.
func upgradeInvoice(ctx context.Context, tx *repository.Tx, in *stripe.Invoice) (*uuid.UUID, error) {
	if in.Parent == nil || in.Parent.SubscriptionDetails == nil {
		return nil, nil
	}
	id, err := uuid.Parse(in.Parent.SubscriptionDetails.Metadata["invoice_id"])
	if err != nil {
		return nil, nil
	}
	inv, err := tx.LockInvoiceByID(ctx, id)
	if errors.Is(err, repository.ErrNotFound) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	if inv.Kind != entity.InvoiceUpgrade || inv.Rail != entity.RailStripe || inv.Status != entity.InvoiceOpen ||
		(inv.StripeInvoiceID != "" && inv.StripeInvoiceID != in.ID) {
		return nil, nil
	}
	if err := tx.SetStripeInvoice(ctx, inv.ID, in.ID); err != nil {
		return nil, err
	}
	return &inv.ID, nil
}

func subscriptionOf(in *stripe.Invoice) string {
	if in.Parent != nil && in.Parent.SubscriptionDetails != nil && in.Parent.SubscriptionDetails.Subscription != nil {
		return in.Parent.SubscriptionDetails.Subscription.ID
	}
	return ""
}

// stripeInvoicePaid applies an upgrade charge (the invoice checkout linked) or an automatic
// renewal (a renewal invoice is opened for it here). The first invoice of a subscription is paid
// through checkout.session.completed and skipped. A renewal of an unknown subscription becomes a
// payment_mismatch for the admin queue.
func (u *SubscriptionUsecase) stripeInvoicePaid(ctx context.Context, ev stripe.Event, at time.Time) error {
	var in stripe.Invoice
	if err := json.Unmarshal(ev.Data.Raw, &in); err != nil {
		return err
	}
	reason := in.BillingReason
	if reason != stripe.InvoiceBillingReasonSubscriptionCycle && reason != stripe.InvoiceBillingReasonSubscriptionUpdate {
		return nil
	}
	sub := subscriptionOf(&in)
	var invoiceID *uuid.UUID
	done := false
	err := u.store.InTx(ctx, func(tx *repository.Tx) error {
		inv, err := tx.LockInvoiceByStripeInvoice(ctx, in.ID)
		switch {
		case err == nil:
			done, invoiceID = inv.Status == entity.InvoicePaid, &inv.ID // a resent invoice.paid: already applied
			return nil
		case !errors.Is(err, repository.ErrNotFound):
			return err
		case reason == stripe.InvoiceBillingReasonSubscriptionUpdate:
			// The upgrade's charge can arrive before checkout stored its Stripe invoice id: the
			// invoice_id Upgrade put in the subscription metadata finds it. Anything else (a change
			// made outside Prova) is left unlinked and becomes a payment_mismatch, never a retry loop.
			invoiceID, err = upgradeInvoice(ctx, tx, &in)
			return err
		}
		s, err := tx.LockSubByStripeID(ctx, sub)
		if err != nil || s == nil {
			return err
		}
		plan, err := tx.Plan(ctx, s.PlanCode)
		if err != nil {
			return err
		}
		renewal := entity.Invoice{ID: uuid.New(), AccountID: s.AccountID, SubscriptionID: &s.ID,
			IdempotencyKey: "stripe:" + in.ID, Kind: entity.InvoiceRenewal, PlanCode: plan.Code, Rail: entity.RailStripe,
			AmountVND: plan.PriceVND, Status: entity.InvoiceOpen, ExpiresAt: at.Add(InvoiceTTL), CreatedAt: at}
		if renewal.Number, err = tx.NextInvoiceNumber(ctx, at); err != nil {
			return err
		}
		if err := tx.InsertInvoice(ctx, renewal); err != nil {
			return err
		}
		invoiceID = &renewal.ID
		return tx.SetStripeInvoice(ctx, renewal.ID, in.ID)
	})
	if err != nil || done {
		return err
	}
	return u.ApplyPayment(ctx, PaymentReceived{Provider: ProviderStripe, TxnID: ev.ID, InvoiceID: invoiceID,
		AmountVND: in.AmountPaid, ReceivedAt: at, StripeSubscriptionID: sub})
}

// stripePaymentFailed records a failed automatic charge once. The plan is untouched: it runs to
// the period end and then into grace like VietQR, while Stripe retries the card.
func (u *SubscriptionUsecase) stripePaymentFailed(ctx context.Context, ev stripe.Event) error {
	var in stripe.Invoice
	if err := json.Unmarshal(ev.Data.Raw, &in); err != nil {
		return err
	}
	return u.store.InTx(ctx, func(tx *repository.Tx) error {
		s, err := tx.LockSubByStripeID(ctx, subscriptionOf(&in))
		if err != nil {
			return err
		}
		rec := repository.SubTx{Kind: "payment_failed", Provider: ProviderStripe, ProviderTxnID: ev.ID,
			Actor: "provider_webhook", Note: "stripe invoice " + in.ID}
		if s != nil {
			rec.AccountID, rec.SubscriptionID = &s.AccountID, &s.ID
		}
		_, err = tx.InsertSubTx(ctx, rec)
		return err
	})
}

// stripeSubscriptionDeleted turns renewal off; the paid period still runs to its end.
func (u *SubscriptionUsecase) stripeSubscriptionDeleted(ctx context.Context, ev stripe.Event) error {
	var ss stripe.Subscription
	if err := json.Unmarshal(ev.Data.Raw, &ss); err != nil {
		return err
	}
	return u.store.InTx(ctx, func(tx *repository.Tx) error {
		s, err := tx.LockSubByStripeID(ctx, ss.ID)
		if err != nil || s == nil || !s.Renew {
			return err
		}
		if err := tx.SetRenew(ctx, s.ID, false); err != nil {
			return err
		}
		_, err = tx.InsertSubTx(ctx, repository.SubTx{AccountID: &s.AccountID, SubscriptionID: &s.ID, Kind: "renew_off",
			PlanFrom: s.PlanCode, Actor: "provider_webhook", Note: "stripe subscription deleted"})
		return err
	})
}
