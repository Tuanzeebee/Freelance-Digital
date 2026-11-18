package usecase

import (
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"
)

// Billing (ADR-048 §8): the account is told about its plan with ids, numbers and dates only; never
// the provider, the transaction id or a reason text.

func TestBuild_BillingEvents_PlanNumbersDatesOnly(t *testing.T) {
	end := time.Date(2026, 12, 14, 8, 0, 0, 0, time.UTC)
	invoice := uuid.MustParse("88888888-8888-8888-8888-888888888888")
	for _, tc := range []struct {
		key  string
		p    map[string]any
		want map[string]any
	}{
		{TopicRenewalDue, map[string]any{"plan": "plus", "period_end": end, "amount_vnd": 130000},
			map[string]any{"plan": "plus", "period_end": "2026-12-14T08:00:00Z", "amount_vnd": "130000"}},
		{TopicSubscriptionActivated, map[string]any{"plan": "pro", "kind": "upgraded", "period_end": end},
			map[string]any{"plan": "pro", "change": "upgraded", "period_end": "2026-12-14T08:00:00Z"}},
		{TopicSubscriptionExpired, map[string]any{"plan": "plus"}, map[string]any{"plan": "plus"}},
		{TopicPaymentMismatch, map[string]any{"invoice_id": invoice, "amount_vnd": 25000, "provider": "sepay",
			"txn_id": "FT123", "reason": "amount differs"},
			map[string]any{"invoice_id": invoice.String(), "amount_vnd": "25000"}},
	} {
		tc.p["account_id"] = clientID
		got, err := BuildNotifications(ExchangePlatformEvents, tc.key, dot1Payload(t, tc.p), "msg-b")
		if err != nil {
			t.Fatalf("%s: %v", tc.key, err)
		}
		assertNotifications(t, got, []want{{clientID, tc.key, tc.want}}, "msg-b")
	}
}

func TestBuild_PaymentMismatch_NoAccount_NobodyTold(t *testing.T) {
	got, err := BuildNotifications(ExchangePlatformEvents, TopicPaymentMismatch,
		dot1Payload(t, map[string]any{"provider": "sepay", "txn_id": "FT1", "amount_vnd": 1}), "m")
	if err != nil || len(got) != 0 {
		t.Fatalf("got %v, %v", got, err)
	}
}

func TestBuild_BillingEvent_NoAccount_Permanent(t *testing.T) {
	_, err := BuildNotifications(ExchangePlatformEvents, TopicSubscriptionExpired, dot1Payload(t, map[string]any{"plan": "plus"}), "m")
	if !errors.Is(err, ErrPermanent) {
		t.Fatalf("err = %v", err)
	}
}

func TestBuild_TopupEvents_TellTheAccount(t *testing.T) {
	topup := uuid.MustParse("99999999-9999-9999-9999-999999999999")
	base := map[string]any{"account_id": clientID, "topup_id": topup, "chain_id": 43113, "amount_wei": "50000000000000000"}
	got, err := BuildNotifications(ExchangePlatformEvents, TopicTopupSent, dot1Payload(t, base), "m1")
	if err != nil {
		t.Fatal(err)
	}
	assertNotifications(t, got, []want{{clientID, TopicTopupSent, map[string]any{"topup_id": topup.String(),
		"chain_id": "43113", "amount_wei": "50000000000000000"}}}, "m1")
	base["reason"] = "FAUCET_LOW"
	got, err = BuildNotifications(ExchangePlatformEvents, TopicTopupFailed, dot1Payload(t, base), "m2")
	if err != nil {
		t.Fatal(err)
	}
	assertNotifications(t, got, []want{{clientID, TopicTopupFailed, map[string]any{"topup_id": topup.String(),
		"chain_id": "43113", "amount_wei": "50000000000000000", "reason": "FAUCET_LOW"}}}, "m2")
}

func TestBuild_TopupEvent_NoAccount_Permanent(t *testing.T) {
	if _, err := BuildNotifications(ExchangePlatformEvents, TopicTopupSent, dot1Payload(t, map[string]any{"amount_wei": "1"}), "m"); !errors.Is(err, ErrPermanent) {
		t.Fatalf("err = %v", err)
	}
}
