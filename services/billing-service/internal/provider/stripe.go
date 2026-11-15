// Package provider talks to payment providers. Stripe runs in test mode only (ADR-048 R1).
package provider

import (
	"context"
	"errors"
	"fmt"
	"sync"
	"time"

	"github.com/stripe/stripe-go/v87"
	"github.com/stripe/stripe-go/v87/webhook"

	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/entity"
)

// Stripe creates Checkout Sessions and subscription changes and verifies webhooks. Prices and the
// Plus intro coupon are found or created in Stripe from billing.plans, so the plans table stays
// the only price list: a price change makes a new lookup key and a new Stripe price.
type Stripe struct {
	sc                    *stripe.Client
	webhookSecret         string
	successURL, cancelURL string

	mu     sync.Mutex
	prices map[string]string // lookup key -> price id
	coupon map[string]bool   // coupon ids known to exist
}

// StripeConfig configures NewStripe. BackendURL is empty except in tests.
type StripeConfig struct {
	SecretKey, WebhookSecret, SuccessURL, CancelURL, BackendURL string
}

// NewStripe returns a Stripe client, or nil when no key is configured (rail off).
func NewStripe(c StripeConfig) *Stripe {
	if c.SecretKey == "" {
		return nil
	}
	cfg := &stripe.BackendConfig{MaxNetworkRetries: stripe.Int64(3)} // retries reuse the idempotency key
	if c.BackendURL != "" {
		cfg.URL = stripe.String(c.BackendURL)
	}
	return &Stripe{sc: stripe.NewClient(c.SecretKey, stripe.WithBackends(stripe.NewBackendsWithConfig(cfg))),
		webhookSecret: c.WebhookSecret, successURL: c.SuccessURL, cancelURL: c.CancelURL,
		prices: map[string]string{}, coupon: map[string]bool{}}
}

// ParseWebhook verifies the Stripe-Signature header (HMAC, at most 300 s old) and decodes the event.
func (s *Stripe) ParseWebhook(body []byte, signature string) (stripe.Event, error) {
	ev, err := webhook.ConstructEvent(body, signature, s.webhookSecret)
	if err != nil {
		return ev, fmt.Errorf("Stripe.ParseWebhook: %w", err)
	}
	return ev, nil
}

func (s *Stripe) price(ctx context.Context, plan entity.Plan) (string, error) {
	key := fmt.Sprintf("prova_%s_%d_vnd_%dd", plan.Code, plan.PriceVND, plan.PeriodDays)
	s.mu.Lock()
	defer s.mu.Unlock()
	if id, ok := s.prices[key]; ok {
		return id, nil
	}
	for p, err := range s.sc.V1Prices.List(ctx, &stripe.PriceListParams{LookupKeys: []*string{stripe.String(key)}}).All(ctx) {
		if err != nil {
			return "", fmt.Errorf("Stripe.price: list: %w", err)
		}
		s.prices[key] = p.ID
		return p.ID, nil
	}
	p, err := s.sc.V1Prices.Create(ctx, &stripe.PriceCreateParams{
		Params:      stripe.Params{IdempotencyKey: stripe.String(key)},
		Currency:    stripe.String("vnd"), // zero-decimal: unit_amount is whole đồng
		UnitAmount:  stripe.Int64(plan.PriceVND),
		LookupKey:   stripe.String(key),
		ProductData: &stripe.PriceCreateProductDataParams{Name: stripe.String("Prova " + plan.Code)},
		Recurring: &stripe.PriceCreateRecurringParams{Interval: stripe.String("day"),
			IntervalCount: stripe.Int64(int64(plan.PeriodDays))}, // same period length as VietQR
	})
	if err != nil {
		return "", fmt.Errorf("Stripe.price: create: %w", err)
	}
	s.prices[key] = p.ID
	return p.ID, nil
}

// introCoupon is a once-only amount-off coupon taking the plan price down to the intro price.
func (s *Stripe) introCoupon(ctx context.Context, plan entity.Plan, off int64) (string, error) {
	id := fmt.Sprintf("prova-%s-intro-%d", plan.Code, off)
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.coupon[id] {
		return id, nil
	}
	_, err := s.sc.V1Coupons.Retrieve(ctx, id, nil)
	var se *stripe.Error
	if errors.As(err, &se) && se.Code == stripe.ErrorCodeResourceMissing {
		_, err = s.sc.V1Coupons.Create(ctx, &stripe.CouponCreateParams{ID: stripe.String(id),
			AmountOff: stripe.Int64(off), Currency: stripe.String("vnd"), Duration: stripe.String("once"),
			Name: stripe.String("Prova " + plan.Code + " intro")})
	}
	if err != nil {
		return "", fmt.Errorf("Stripe.introCoupon: %w", err)
	}
	s.coupon[id] = true
	return id, nil
}

// CreateCheckout opens a subscription Checkout Session for a new-plan invoice. The invoice id is
// in the idempotency key and is the client_reference_id, so a retried checkout gets the same session.
func (s *Stripe) CreateCheckout(ctx context.Context, inv entity.Invoice, plan entity.Plan) (string, error) {
	price, err := s.price(ctx, plan)
	if err != nil {
		return "", err
	}
	meta := map[string]string{"account_id": inv.AccountID.String(), "invoice_id": inv.ID.String()}
	p := &stripe.CheckoutSessionCreateParams{
		Params:            stripe.Params{IdempotencyKey: stripe.String("checkout:" + inv.ID.String())},
		Mode:              stripe.String("subscription"),
		ClientReferenceID: stripe.String(inv.ID.String()),
		LineItems:         []*stripe.CheckoutSessionCreateLineItemParams{{Price: stripe.String(price), Quantity: stripe.Int64(1)}},
		Metadata:          meta,
		SubscriptionData:  &stripe.CheckoutSessionCreateSubscriptionDataParams{Metadata: meta},
		SuccessURL:        stripe.String(s.successURL),
		CancelURL:         stripe.String(s.cancelURL),
		ExpiresAt:         stripe.Int64(inv.CreatedAt.Add(31 * time.Minute).Unix()), // Stripe's minimum is 30 min
	}
	if off := plan.PriceVND - inv.AmountVND; off > 0 {
		c, err := s.introCoupon(ctx, plan, off)
		if err != nil {
			return "", err
		}
		p.Discounts = []*stripe.CheckoutSessionCreateDiscountParams{{Coupon: stripe.String(c)}}
	}
	sess, err := s.sc.V1CheckoutSessions.Create(ctx, p)
	if err != nil {
		return "", fmt.Errorf("Stripe.CreateCheckout: %w", err)
	}
	return sess.URL, nil
}

// Upgrade swaps the subscription to plan's price with a new billing period starting now and no
// proration (D11). Stripe charges the card on file at once; error_if_incomplete fails the call
// instead of leaving an unpaid change. Returns the Stripe invoice that invoice.paid will carry.
func (s *Stripe) Upgrade(ctx context.Context, subscriptionID string, inv entity.Invoice, plan entity.Plan) (string, error) {
	price, err := s.price(ctx, plan)
	if err != nil {
		return "", err
	}
	sub, err := s.sc.V1Subscriptions.Retrieve(ctx, subscriptionID, nil)
	if err != nil {
		return "", fmt.Errorf("Stripe.Upgrade: retrieve: %w", err)
	}
	if sub.Items == nil || len(sub.Items.Data) != 1 {
		return "", fmt.Errorf("Stripe.Upgrade: subscription %s has no single item", subscriptionID)
	}
	params := &stripe.SubscriptionUpdateParams{
		Params:            stripe.Params{IdempotencyKey: stripe.String("upgrade:" + inv.ID.String())},
		Items:             []*stripe.SubscriptionUpdateItemParams{{ID: stripe.String(sub.Items.Data[0].ID), Price: stripe.String(price)}},
		ProrationBehavior: stripe.String("none"),
		PaymentBehavior:   stripe.String("error_if_incomplete"),
		CancelAtPeriodEnd: stripe.Bool(false),
		// invoice.paid carries this, so the charge finds its invoice even before Upgrade returns.
		Metadata: map[string]string{"invoice_id": inv.ID.String()},
	}
	// API 2026-10-28.endive takes billing_cycle_anchor as an object; stripe-go v87.1.0's
	// BillingCycleAnchorNow still sends the old string form, which Stripe refuses ("Invalid object").
	params.AddExtra("billing_cycle_anchor[type]", "now")
	up, err := s.sc.V1Subscriptions.Update(ctx, subscriptionID, params)
	if err != nil {
		return "", fmt.Errorf("Stripe.Upgrade: update: %w", err)
	}
	if up.LatestInvoice == nil || up.LatestInvoice.ID == "" {
		return "", fmt.Errorf("Stripe.Upgrade: no invoice for the change")
	}
	return up.LatestInvoice.ID, nil
}

// SetCancelAtPeriodEnd turns Stripe's automatic renewal off (true) or back on (false).
func (s *Stripe) SetCancelAtPeriodEnd(ctx context.Context, subscriptionID string, cancel bool) error {
	if _, err := s.sc.V1Subscriptions.Update(ctx, subscriptionID,
		&stripe.SubscriptionUpdateParams{CancelAtPeriodEnd: stripe.Bool(cancel)}); err != nil {
		return fmt.Errorf("Stripe.SetCancelAtPeriodEnd: %w", err)
	}
	return nil
}
