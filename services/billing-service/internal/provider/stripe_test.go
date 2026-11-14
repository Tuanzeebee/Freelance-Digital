package provider

import (
	"context"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/provider/stripetest"
)

var plus = entity.Plan{Code: "plus", PriceVND: 130000, PeriodDays: 30}

func newFake(t *testing.T) (*Stripe, *stripetest.Server) {
	f := stripetest.New(t)
	return NewStripe(StripeConfig{SecretKey: "sk_test_x", WebhookSecret: stripetest.WebhookSecret,
		SuccessURL: "https://ok", CancelURL: "https://cancel", BackendURL: f.URL}), f
}

func TestNewStripe_NoKey_Nil(t *testing.T) {
	if NewStripe(StripeConfig{}) != nil {
		t.Fatal("rail must be off without a key")
	}
}

func TestStripe_CreateCheckout_IntroCouponAndSessionParams(t *testing.T) {
	s, f := newFake(t)
	inv := entity.Invoice{ID: uuid.New(), AccountID: uuid.New(), AmountVND: 26000, CreatedAt: time.Now()}
	url, err := s.CreateCheckout(context.Background(), inv, plus)
	if err != nil || url == "" {
		t.Fatalf("url=%q err=%v", url, err)
	}
	price := f.Requests("/v1/prices")
	if len(price) != 2 || price[1].Form.Get("unit_amount") != "130000" || price[1].Form.Get("currency") != "vnd" ||
		price[1].Form.Get("recurring[interval]") != "day" || price[1].Form.Get("recurring[interval_count]") != "30" {
		t.Fatalf("price calls = %+v", price)
	}
	if c := f.Requests("/v1/coupons"); len(c) != 2 || c[1].Form.Get("amount_off") != "104000" || c[1].Form.Get("duration") != "once" {
		t.Fatalf("coupon calls = %+v", c)
	}
	sess := f.Requests("/v1/checkout/sessions")
	if len(sess) != 1 {
		t.Fatalf("sessions = %d", len(sess))
	}
	form := sess[0].Form
	if form.Get("mode") != "subscription" || form.Get("client_reference_id") != inv.ID.String() ||
		form.Get("subscription_data[metadata][account_id]") != inv.AccountID.String() ||
		form.Get("discounts[0][coupon]") != "prova-plus-intro-104000" || sess[0].Idempotency != "checkout:"+inv.ID.String() {
		t.Fatalf("session form = %v idem=%s", form, sess[0].Idempotency)
	}
	// Second checkout: price and coupon come from the cache.
	inv2 := entity.Invoice{ID: uuid.New(), AccountID: uuid.New(), AmountVND: 130000, CreatedAt: time.Now()}
	if _, err := s.CreateCheckout(context.Background(), inv2, plus); err != nil {
		t.Fatal(err)
	}
	if len(f.Requests("/v1/prices")) != 2 || len(f.Requests("/v1/coupons")) != 2 {
		t.Fatal("price or coupon looked up again")
	}
	if last := f.Requests("/v1/checkout/sessions")[1].Form; last.Get("discounts[0][coupon]") != "" {
		t.Fatalf("full price checkout got a coupon: %v", last)
	}
}

func TestStripe_Upgrade_NoProrationAnchorNow(t *testing.T) {
	s, f := newFake(t)
	pro := entity.Plan{Code: "pro", PriceVND: 520000, PeriodDays: 30}
	sid, err := s.Upgrade(context.Background(), "sub_1", entity.Invoice{ID: uuid.New()}, pro)
	if err != nil || sid == "" {
		t.Fatalf("invoice=%q err=%v", sid, err)
	}
	var upd []stripetest.Request
	for _, r := range f.Requests("/v1/subscriptions/sub_1") {
		if r.Method == "POST" {
			upd = append(upd, r)
		}
	}
	if len(upd) != 1 {
		t.Fatalf("updates = %d", len(upd))
	}
	form := upd[0].Form
	if form.Get("proration_behavior") != "none" || form.Get("billing_cycle_anchor[type]") != "now" || form.Get("billing_cycle_anchor") != "" ||
		form.Get("items[0][id]") != "si_sub_1" || form.Get("payment_behavior") != "error_if_incomplete" {
		t.Fatalf("update form = %v", form)
	}
	f.FailUpdate = true
	if _, err := s.Upgrade(context.Background(), "sub_1", entity.Invoice{ID: uuid.New()}, pro); err == nil {
		t.Fatal("declined card must fail the upgrade")
	}
}

func TestStripe_ParseWebhook_SignatureAndAge(t *testing.T) {
	s, _ := newFake(t)
	body, sig := stripetest.Event("evt_1", "ping", map[string]any{"id": "x"}, time.Now())
	if ev, err := s.ParseWebhook(body, sig); err != nil || ev.ID != "evt_1" {
		t.Fatalf("ev=%v err=%v", ev.ID, err)
	}
	if _, err := s.ParseWebhook(body, "t=1,v1=00"); err == nil {
		t.Fatal("bad signature accepted")
	}
	old, oldSig := stripetest.SignedAt("evt_2", "ping", map[string]any{"id": "x"}, time.Now(), time.Now().Add(-10*time.Minute))
	if _, err := s.ParseWebhook(old, oldSig); err == nil {
		t.Fatal("10-minute-old signature accepted")
	}
}
