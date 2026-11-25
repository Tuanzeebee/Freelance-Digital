package usecase

import (
	"errors"
	"testing"

	"github.com/google/uuid"
)

// Deliveries (docs/planning/delivery-milestone 05 §5): milestone and submission number, never the note,
// the reason, a link or a file name; an acceptance says whether the system made it.

func TestBuild_DeliveryEvents_MilestoneAndVersion_NoNoteOrReason(t *testing.T) {
	contractID := uuid.MustParse("77777777-7777-7777-7777-777777777777")
	base := map[string]any{"job_id": jobID.String(), "job_title": "Landing page", "contract_id": contractID.String(), "version": "3",
		"milestone_seq": "2", "delivery_version": "1"}
	for _, tc := range []struct {
		key  string
		auto any
		want map[string]any
	}{
		{TopicDeliverySubmitted, nil, base},
		{TopicDeliveryRevisionRequested, nil, base},
		{TopicDeliveryAccepted, false, merge(base, map[string]any{"auto": ""})},
		{TopicDeliveryAccepted, true, merge(base, map[string]any{"auto": "1"})},
	} {
		p := map[string]any{"contract_id": contractID, "version": 3, "milestone_seq": 2, "delivery_version": 1,
			"recipient_ids": []uuid.UUID{clientID}, "note": "secret", "reason": "secret", "links": []string{"https://x"}}
		if tc.auto != nil {
			p["auto"] = tc.auto
		}
		got, err := BuildNotifications(ExchangePlatformEvents, tc.key, dot1Payload(t, p), "msg-d")
		if err != nil {
			t.Fatalf("%s: %v", tc.key, err)
		}
		assertNotifications(t, got, []want{{clientID, tc.key, tc.want}}, "msg-d")
	}
}

func TestBuild_ContractCompleted_BothParties(t *testing.T) {
	contractID := uuid.MustParse("77777777-7777-7777-7777-777777777777")
	got, err := BuildNotifications(ExchangePlatformEvents, TopicContractCompleted, dot1Payload(t, map[string]any{
		"contract_id": contractID, "version": 1, "recipient_ids": []uuid.UUID{clientID, freelA}}), "msg-c")
	if err != nil {
		t.Fatal(err)
	}
	data := map[string]any{"job_id": jobID.String(), "job_title": "Landing page", "contract_id": contractID.String(), "version": "1"}
	assertNotifications(t, got, []want{{clientID, TopicContractCompleted, data}, {freelA, TopicContractCompleted, data}}, "msg-c")
}

func TestBuild_DeliveryEvent_NoMilestoneOrVersion_Permanent(t *testing.T) {
	contractID := uuid.New()
	for _, p := range []map[string]any{
		{"contract_id": contractID, "delivery_version": 1, "recipient_ids": []uuid.UUID{clientID}},
		{"contract_id": contractID, "milestone_seq": 1, "recipient_ids": []uuid.UUID{clientID}},
	} {
		if _, err := BuildNotifications(ExchangePlatformEvents, TopicDeliverySubmitted, dot1Payload(t, p), "m"); !errors.Is(err, ErrPermanent) {
			t.Fatalf("%v: %v, want ErrPermanent", p, err)
		}
	}
}

// The review reminders reuse the contract reminder keys (05 §5): review_due_soon to the client at level 1,
// review_overdue to both at levels 2 and 3.
func TestBuild_ReviewReminders_KindLevelMilestone(t *testing.T) {
	contractID := uuid.MustParse("77777777-7777-7777-7777-777777777777")
	for _, tc := range []struct {
		key, reminder string
		level         int
	}{{TopicContractReminder, "review_due_soon", 1}, {TopicContractOverdue, "review_overdue", 2}, {TopicContractOverdue, "review_overdue", 3}} {
		got, err := BuildNotifications(ExchangePlatformEvents, tc.key, dot1Payload(t, map[string]any{"contract_id": contractID,
			"version": 1, "reminder": tc.reminder, "level": tc.level, "milestone_seq": 1, "recipient_ids": []uuid.UUID{clientID}}), "msg-r")
		if err != nil {
			t.Fatal(err)
		}
		if d := got[0].Data; d["reminder"] != tc.reminder || d["level"] != itoa(tc.level) || d["milestone_seq"] != "1" {
			t.Fatalf("%s %s: %v", tc.key, tc.reminder, d)
		}
	}
}

func merge(a, b map[string]any) map[string]any {
	out := map[string]any{}
	for k, v := range a {
		out[k] = v
	}
	for k, v := range b {
		out[k] = v
	}
	return out
}

func itoa(n int) string { return string(rune('0' + n)) }

// Milestone payment records (ADR-062 G10): the milestone only, never the method, reference, amount, note
// or reason; job-service names the recipient (the other party).
func TestBuild_PaymentEvents_MilestoneOnly_NoReferenceOrReason(t *testing.T) {
	contractID := uuid.MustParse("77777777-7777-7777-7777-777777777777")
	data := map[string]any{"job_id": jobID.String(), "job_title": "Landing page", "contract_id": contractID.String(), "version": "2",
		"milestone_seq": "1"}
	for _, key := range []string{TopicPaymentDeclared, TopicPaymentConfirmed, TopicPaymentContested} {
		p := map[string]any{"contract_id": contractID, "version": 2, "milestone_seq": 1, "recipient_ids": []uuid.UUID{freelA},
			"reference": "FT123", "method": "bank_transfer", "amount_vnd": 5000000, "note": "secret", "reason": "secret"}
		got, err := BuildNotifications(ExchangePlatformEvents, key, dot1Payload(t, p), "msg-p")
		if err != nil {
			t.Fatalf("%s: %v", key, err)
		}
		assertNotifications(t, got, []want{{freelA, key, data}}, "msg-p")
	}
	p := map[string]any{"contract_id": contractID, "version": 2, "recipient_ids": []uuid.UUID{freelA}}
	if _, err := BuildNotifications(ExchangePlatformEvents, TopicPaymentDeclared, dot1Payload(t, p), "m"); !errors.Is(err, ErrPermanent) {
		t.Fatalf("no milestone_seq: %v, want ErrPermanent", err)
	}
}
