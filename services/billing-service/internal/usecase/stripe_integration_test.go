package usecase

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stripe/stripe-go/v87"

	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/provider"
	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/provider/stripetest"
)

func newStripeSubs(t *testing.T, at time.Time) (*SubscriptionUsecase, *pgxpool.Pool, *stripetest.Server) {
	t.Helper()
	u, _, pool := newSubs(t, at)
	f := stripetest.New(t)
	u.Stripe = provider.NewStripe(provider.StripeConfig{SecretKey: "sk_test_x", WebhookSecret: stripetest.WebhookSecret,
		SuccessURL: "https://ok", CancelURL: "https://cancel", BackendURL: f.URL})
	return u, pool, f
}

func stripeCheckout(t *testing.T, u *SubscriptionUsecase, acct uuid.UUID, plan, kind string) (*CheckoutResult, error) {
	t.Helper()
	return u.Checkout(context.Background(), acct, CheckoutInput{Plan: plan, Kind: kind, Rail: entity.RailStripe,
		IdempotencyKey: uuid.NewString()})
}

func event(t *testing.T, u *SubscriptionUsecase, typ string, obj map[string]any, at time.Time) stripe.Event {
	t.Helper()
	body, sig := stripetest.Event("evt_"+uuid.NewString()[:12], typ, obj, at)
	ev, err := u.Stripe.ParseWebhook(body, sig)
	if err != nil {
		t.Fatal(err)
	}
	return ev
}

func handle(t *testing.T, u *SubscriptionUsecase, ev stripe.Event) {
	t.Helper()
	if err := u.HandleStripeEvent(context.Background(), ev); err != nil {
		t.Fatalf("%s: %v", ev.Type, err)
	}
}

func stripeSubID(t *testing.T, pool *pgxpool.Pool, acct uuid.UUID) string {
	t.Helper()
	var id *string
	_ = pool.QueryRow(context.Background(), `SELECT stripe_subscription_id FROM billing.subscriptions
		WHERE account_id=$1 AND status IN ('active','grace')`, acct).Scan(&id)
	if id == nil {
		return ""
	}
	return *id
}

// stripePlus buys Plus on the Stripe rail at t0 and returns the account and its Stripe subscription.
func stripePlus(t *testing.T, u *SubscriptionUsecase) (uuid.UUID, string) {
	t.Helper()
	acct := uuid.New()
	res, err := stripeCheckout(t, u, acct, "plus", "new")
	if err != nil {
		t.Fatal(err)
	}
	sub := "sub_" + uuid.NewString()[:8]
	handle(t, u, event(t, u, "checkout.session.completed", stripetest.SessionCompleted(res.Invoice.ID.String(), sub, 26000), t0))
	return acct, sub
}

func TestCheckout_StripeNew_ReturnsCheckoutURLIntroPrice(t *testing.T) {
	u, _, f := newStripeSubs(t, t0)
	res, err := stripeCheckout(t, u, uuid.New(), "plus", "new")
	if err != nil {
		t.Fatal(err)
	}
	if res.CheckoutURL == "" || res.QR != nil || res.Invoice.AmountVND != 26000 || res.Invoice.Rail != "stripe" {
		t.Fatalf("result = %+v", res)
	}
	if n := len(f.Requests("/v1/checkout/sessions")); n != 1 {
		t.Fatalf("sessions = %d", n)
	}
}

func TestStripe_SessionCompleted_ActivatesPlusWithSubscription(t *testing.T) {
	u, pool, _ := newStripeSubs(t, t0)
	acct, sub := stripePlus(t, u)
	s := liveRow(t, pool, acct)
	if s == nil || s.plan != "plus" || !s.start.Equal(t0) {
		t.Fatalf("sub = %+v", s)
	}
	if got := stripeSubID(t, pool, acct); got != sub {
		t.Fatalf("stripe_subscription_id = %q", got)
	}
	if w := wallet(t, pool, acct); w.Balance != 300 {
		t.Fatalf("wallet = %+v", w)
	}
}

func TestStripe_SameEventTwice_Once(t *testing.T) {
	u, pool, _ := newStripeSubs(t, t0)
	acct := uuid.New()
	res, _ := stripeCheckout(t, u, acct, "plus", "new")
	ev := event(t, u, "checkout.session.completed", stripetest.SessionCompleted(res.Invoice.ID.String(), "sub_twice_"+uuid.NewString()[:8], 26000), t0)
	handle(t, u, ev)
	handle(t, u, ev)
	if k := subtxKinds(t, pool, acct); k["activated"] != 1 || k["payment_received"] != 1 {
		t.Fatalf("history = %v", k)
	}
}

func TestStripe_InvoicePaidCycle_RenewsFromOldEnd(t *testing.T) {
	u, pool, _ := newStripeSubs(t, t0)
	acct, sub := stripePlus(t, u)
	end := t0.AddDate(0, 0, 30)
	// The first invoice of the subscription is handled by checkout.session.completed.
	handle(t, u, event(t, u, "invoice.paid", stripetest.Invoice("in_first_"+sub, sub, "subscription_create", 26000), t0))
	inv := stripetest.Invoice("in_cycle_"+sub, sub, "subscription_cycle", 130000)
	handle(t, u, event(t, u, "invoice.paid", inv, end))
	handle(t, u, event(t, u, "invoice.paid", inv, end)) // a resend with a new event id
	s := liveRow(t, pool, acct)
	if s == nil || !s.start.Equal(end) || !s.end.Equal(end.AddDate(0, 0, 30)) {
		t.Fatalf("sub = %+v", s)
	}
	if k := subtxKinds(t, pool, acct); k["renewed"] != 1 || k["activated"] != 1 {
		t.Fatalf("history = %v", k)
	}
}

func TestStripe_InvoicePaidUnknownSubscription_Mismatch(t *testing.T) {
	u, pool, _ := newStripeSubs(t, t0)
	sub := "sub_unknown_" + uuid.NewString()[:6]
	ev := event(t, u, "invoice.paid", stripetest.Invoice("in_"+sub, sub, "subscription_cycle", 130000), t0)
	handle(t, u, ev)
	var n int
	_ = pool.QueryRow(context.Background(), `SELECT count(*) FROM billing.subscription_transactions
		WHERE kind='payment_mismatch' AND provider='stripe' AND provider_txn_id=$1`, ev.ID).Scan(&n)
	if n != 1 {
		t.Fatal("no mismatch recorded")
	}
}

func TestStripe_Upgrade_ChargesThenInvoicePaidAppliesPro(t *testing.T) {
	u, pool, f := newStripeSubs(t, t0)
	acct, sub := stripePlus(t, u)
	at := t0.AddDate(0, 0, 10)
	u.now = fixedClock(at)
	res, err := stripeCheckout(t, u, acct, "pro", "upgrade")
	if err != nil || res.Invoice.AmountVND != 520000 || res.CheckoutURL != "" {
		t.Fatalf("res=%+v err=%v", res, err)
	}
	var stripeInv string
	if err := pool.QueryRow(context.Background(), `SELECT stripe_invoice_id FROM billing.invoices WHERE id=$1`,
		res.Invoice.ID).Scan(&stripeInv); err != nil || stripeInv == "" {
		t.Fatalf("stripe_invoice_id=%q err=%v", stripeInv, err)
	}
	if n := len(f.Requests("/v1/subscriptions/" + sub)); n != 2 { // retrieve + update
		t.Fatalf("subscription calls = %d", n)
	}
	handle(t, u, event(t, u, "invoice.paid", stripetest.Invoice(stripeInv, sub, "subscription_update", 520000), at))
	s := liveRow(t, pool, acct)
	if s == nil || s.plan != "pro" || !s.start.Equal(at) {
		t.Fatalf("sub = %+v", s)
	}
	if w := wallet(t, pool, acct); w.Balance != 800 {
		t.Fatalf("wallet = %+v (300 + 500)", w)
	}
}

func TestStripe_UpgradeDeclined_InvoiceStaysOpen(t *testing.T) {
	u, pool, f := newStripeSubs(t, t0)
	acct, _ := stripePlus(t, u)
	f.FailUpdate = true
	if _, err := stripeCheckout(t, u, acct, "pro", "upgrade"); !errors.Is(err, ErrProvider) {
		t.Fatalf("err = %v, want ErrProvider", err)
	}
	if s := liveRow(t, pool, acct); s.plan != "plus" {
		t.Fatalf("plan = %s", s.plan)
	}
}

func TestStripe_PaymentFailed_RecordedOnceStaysActive(t *testing.T) {
	u, pool, _ := newStripeSubs(t, t0)
	acct, sub := stripePlus(t, u)
	ev := event(t, u, "invoice.payment_failed", stripetest.Invoice("in_fail_"+sub, sub, "subscription_cycle", 0), t0.AddDate(0, 0, 30))
	handle(t, u, ev)
	handle(t, u, ev)
	if k := subtxKinds(t, pool, acct); k["payment_failed"] != 1 {
		t.Fatalf("history = %v", k)
	}
	if s := liveRow(t, pool, acct); s == nil || s.status != "active" {
		t.Fatalf("sub = %+v", s)
	}
}

func TestStripe_SubscriptionDeleted_RenewOff(t *testing.T) {
	u, pool, _ := newStripeSubs(t, t0)
	acct, sub := stripePlus(t, u)
	handle(t, u, event(t, u, "customer.subscription.deleted", map[string]any{"id": sub, "object": "subscription"}, t0))
	var renew bool
	_ = pool.QueryRow(context.Background(), `SELECT renew FROM billing.subscriptions WHERE account_id=$1`, acct).Scan(&renew)
	if renew || subtxKinds(t, pool, acct)["renew_off"] != 1 {
		t.Fatal("renew still on")
	}
}

func TestStripe_UnknownEvent_Ignored(t *testing.T) {
	u, _, _ := newStripeSubs(t, t0)
	handle(t, u, event(t, u, "customer.created", map[string]any{"id": "cus_1", "object": "customer"}, t0))
}

func TestStripe_SetRenew_CancelAtPeriodEnd(t *testing.T) {
	u, _, f := newStripeSubs(t, t0)
	acct, sub := stripePlus(t, u)
	if err := u.SetRenew(context.Background(), acct, false); err != nil {
		t.Fatal(err)
	}
	reqs := f.Requests("/v1/subscriptions/" + sub)
	if len(reqs) != 1 || reqs[0].Form.Get("cancel_at_period_end") != "true" {
		t.Fatalf("calls = %+v", reqs)
	}
}

func TestCheckout_VietQRWhileStripeRenews_Conflict(t *testing.T) {
	u, _, _ := newStripeSubs(t, t0)
	acct, _ := stripePlus(t, u)
	_, err := u.Checkout(context.Background(), acct, CheckoutInput{Plan: "plus", Kind: "renewal", Rail: entity.RailVietQR,
		IdempotencyKey: uuid.NewString()})
	if !errors.Is(err, ErrKindNotAllowed) {
		t.Fatalf("err = %v (Stripe renews this plan by itself)", err)
	}
	if _, err := stripeCheckout(t, u, acct, "plus", "renewal"); !errors.Is(err, ErrKindNotAllowed) {
		t.Fatalf("stripe renewal err = %v", err)
	}
	// Once Stripe renewal is off the plan can be renewed by VietQR, which takes the plan off Stripe.
	if err := u.SetRenew(context.Background(), acct, false); err != nil {
		t.Fatal(err)
	}
	if _, err := u.Checkout(context.Background(), acct, CheckoutInput{Plan: "plus", Kind: "renewal", Rail: entity.RailVietQR,
		IdempotencyKey: uuid.NewString()}); err != nil {
		t.Fatal(err)
	}
}

func TestStripe_VietQRRenewal_MovesPlanOffStripe(t *testing.T) {
	u, pool, _ := newStripeSubs(t, t0)
	acct, _ := stripePlus(t, u)
	if err := u.SetRenew(context.Background(), acct, false); err != nil {
		t.Fatal(err)
	}
	inv := checkout(t, u, acct, "plus", "renewal").Invoice
	pay(t, u, inv, 130000, "T"+uuid.NewString()[:8], t0.AddDate(0, 0, 20))
	var rail string
	var sid *string
	_ = pool.QueryRow(context.Background(), `SELECT rail, stripe_subscription_id FROM billing.subscriptions
		WHERE account_id=$1`, acct).Scan(&rail, &sid)
	if rail != "vietqr" || sid != nil {
		t.Fatalf("rail=%s stripe=%v", rail, sid)
	}
}

func TestStripe_UpgradeInvoiceBeforeLink_FoundByMetadata(t *testing.T) {
	u, pool, _ := newStripeSubs(t, t0)
	acct, sub := stripePlus(t, u)
	at := t0.AddDate(0, 0, 5)
	u.now = fixedClock(at)
	res, err := stripeCheckout(t, u, acct, "pro", "upgrade")
	if err != nil {
		t.Fatal(err)
	}
	// Stripe's invoice.paid races checkout: a different Stripe invoice id than the one stored, found
	// through the invoice_id the upgrade put in the subscription metadata.
	inv := stripetest.InvoiceWithMeta("in_race_"+uuid.NewString()[:8], sub, "subscription_update", 520000,
		map[string]string{"invoice_id": res.Invoice.ID.String()})
	_, _ = pool.Exec(context.Background(), `UPDATE billing.invoices SET stripe_invoice_id=NULL WHERE id=$1`, res.Invoice.ID)
	handle(t, u, event(t, u, "invoice.paid", inv, at))
	if s := liveRow(t, pool, acct); s == nil || s.plan != "pro" {
		t.Fatalf("sub = %+v", s)
	}
}

func TestStripe_ForeignSubscriptionUpdate_MismatchNotRetried(t *testing.T) {
	u, pool, _ := newStripeSubs(t, t0)
	acct, sub := stripePlus(t, u)
	ev := event(t, u, "invoice.paid", stripetest.Invoice("in_foreign_"+uuid.NewString()[:8], sub, "subscription_update", 130000), t0)
	handle(t, u, ev) // no error: Stripe must not redeliver forever
	var n int
	_ = pool.QueryRow(context.Background(), `SELECT count(*) FROM billing.subscription_transactions
		WHERE kind='payment_mismatch' AND provider_txn_id=$1`, ev.ID).Scan(&n)
	if n != 1 {
		t.Fatalf("mismatch rows = %d", n)
	}
	if s := liveRow(t, pool, acct); s.plan != "plus" {
		t.Fatalf("plan = %s", s.plan)
	}
}
