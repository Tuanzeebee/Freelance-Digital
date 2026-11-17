package usecase

import (
	"errors"
	"testing"

	"github.com/google/uuid"
)

// Disputes and violations (ADR-006): who is told what, values only, never a message or a rationale.

var (
	buyerID  = uuid.MustParse("88888888-8888-8888-8888-888888888888")
	sellerID = uuid.MustParse("99999999-9999-9999-9999-999999999999")
)

// casePayloadOf is dispute-service's caseMessage as it is put on the wire (events.go there),
// with fields nobody may copy into a notification.
func casePayloadOf(t *testing.T, kind string, extra map[string]any) []byte {
	m := map[string]any{
		"event_id": "e", "schema_version": 1, "case_id": uuid.NewString(), "case_no": "DSP-2026-000042", "kind": kind,
		"status": "AWAITING_SELLER", "order_id": uuid.NewString(), "asset_id": uuid.NewString(),
		"buyer_id": buyerID, "seller_id": sellerID, "seller_silent": false, "occurred_at": "2026-11-15T10:00:00Z",
		"message": "secret", "rationale": "secret", "body": "secret",
	}
	for k, v := range extra {
		m[k] = v
	}
	return payload(t, m)
}

func caseData(role string, over map[string]any) map[string]any {
	d := map[string]any{"case_no": "DSP-2026-000042", "case_kind": caseOrderDispute, "role": role, "outcome": "",
		"decided_via": "", "action": "", "seller_silent": "", "reason": "", "frozen_until": ""}
	for k, v := range over {
		d[k] = v
	}
	return d
}

func TestBuild_DisputeEvents_RightParties(t *testing.T) {
	for _, tc := range []struct {
		name  string
		key   string
		kind  string
		extra map[string]any
		wants []want
	}{
		{"opened tells the seller, who must answer", TopicDisputeOpened, caseOrderDispute, nil,
			[]want{{sellerID, TopicDisputeOpened, caseData("seller", nil)}}},
		{"seller response tells the buyer, with the choice", TopicDisputeSellerResponded, caseOrderDispute, map[string]any{"action": "offer"},
			[]want{{buyerID, TopicDisputeSellerResponded, caseData("buyer", map[string]any{"action": "offer"})}}},
		{"escalated tells both, with the silent flag", TopicDisputeEscalated, caseOrderDispute, map[string]any{"seller_silent": true},
			[]want{
				{buyerID, TopicDisputeEscalated, caseData("buyer", map[string]any{"seller_silent": "1"})},
				{sellerID, TopicDisputeEscalated, caseData("seller", map[string]any{"seller_silent": "1"})},
			}},
		{"decided tells both, with outcome and path", TopicDisputeDecided, caseOrderDispute,
			map[string]any{"outcome": "favor_buyer", "decided_via": "deterministic_rule"},
			[]want{
				{buyerID, TopicDisputeDecided, caseData("buyer", map[string]any{"outcome": "favor_buyer", "decided_via": "deterministic_rule"})},
				{sellerID, TopicDisputeDecided, caseData("seller", map[string]any{"outcome": "favor_buyer", "decided_via": "deterministic_rule"})},
			}},
		{"resolved tells both", TopicDisputeResolved, caseOrderDispute, map[string]any{"outcome": "favor_seller"},
			[]want{
				{buyerID, TopicDisputeResolved, caseData("buyer", map[string]any{"outcome": "favor_seller"})},
				{sellerID, TopicDisputeResolved, caseData("seller", map[string]any{"outcome": "favor_seller"})},
			}},
		{"buyer's appeal tells the seller", TopicDisputeAppealed, caseOrderDispute, map[string]any{"action": "buyer"},
			[]want{{sellerID, TopicDisputeAppealed, caseData("seller", map[string]any{"action": "buyer"})}}},
		{"seller's appeal tells the buyer", TopicDisputeAppealed, caseOrderDispute, map[string]any{"action": "seller"},
			[]want{{buyerID, TopicDisputeAppealed, caseData("buyer", map[string]any{"action": "seller"})}}},
		{"buyer withdrew: the seller", TopicDisputeWithdrawn, caseOrderDispute, nil,
			[]want{{sellerID, TopicDisputeWithdrawn, caseData("seller", nil)}}},
		{"system dispute withdrawn (violation overturned): both", TopicDisputeWithdrawn, caseSystemDispute, nil,
			[]want{
				{buyerID, TopicDisputeWithdrawn, caseData("buyer", map[string]any{"case_kind": caseSystemDispute})},
				{sellerID, TopicDisputeWithdrawn, caseData("seller", map[string]any{"case_kind": caseSystemDispute})},
			}},
		{"system dispute decided (R7 refund): both", TopicDisputeDecided, caseSystemDispute, map[string]any{"outcome": "favor_buyer"},
			[]want{
				{buyerID, TopicDisputeDecided, caseData("buyer", map[string]any{"case_kind": caseSystemDispute, "outcome": "favor_buyer"})},
				{sellerID, TopicDisputeDecided, caseData("seller", map[string]any{"case_kind": caseSystemDispute, "outcome": "favor_buyer"})},
			}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			got, err := BuildNotifications(ExchangePlatformEvents, tc.key, casePayloadOf(t, tc.kind, tc.extra), "msg-1")
			if err != nil {
				t.Fatal(err)
			}
			assertNotifications(t, got, tc.wants, "msg-1")
		})
	}
}

func TestBuild_ViolationEvents_SellerOnly(t *testing.T) {
	vio := func(key string, extra map[string]any) []byte {
		m := map[string]any{"case_no": "VIO-2026-000007"}
		for k, v := range extra {
			m[k] = v
		}
		// a violation has no buyer
		p := casePayloadOf(t, caseViolation, m)
		return p
	}
	data := func(over map[string]any) map[string]any {
		d := caseData("seller", map[string]any{"case_no": "VIO-2026-000007", "case_kind": caseViolation})
		for k, v := range over {
			d[k] = v
		}
		return d
	}
	for _, tc := range []struct {
		key   string
		extra map[string]any
		want  map[string]any
	}{
		{TopicViolationFrozen, map[string]any{"reason": "independent_reports", "frozen_until": "2026-11-22T10:00:00+07:00"},
			data(map[string]any{"reason": "independent_reports", "frozen_until": "2026-11-22T03:00:00Z"})},
		{TopicViolationUnfrozen, map[string]any{"reason": "freeze_expired"}, data(map[string]any{"reason": "freeze_expired"})},
		{TopicViolationRejected, nil, data(nil)},
		{TopicViolationEnforced, map[string]any{"reason": "copyright"}, data(map[string]any{"reason": "copyright"})},
		{TopicViolationClosed, nil, data(nil)},
		{TopicViolationRestored, map[string]any{"seller_tier": 0}, data(nil)},
	} {
		got, err := BuildNotifications(ExchangePlatformEvents, tc.key, vio(tc.key, tc.extra), "msg-v")
		if err != nil {
			t.Fatalf("%s: %v", tc.key, err)
		}
		// A violation payload carries a buyer_id only by mistake; it must still reach the seller alone.
		assertNotifications(t, got, []want{{sellerID, tc.key, tc.want}}, "msg-v")
	}
}

func TestBuild_CaseEvents_NobodyToTell_NoNotification(t *testing.T) {
	for _, tc := range []struct {
		name, key, kind string
	}{
		{"system dispute opened: decided right after", TopicDisputeOpened, caseSystemDispute},
		{"violation escalated (freeze ran out): staff matter", TopicDisputeEscalated, caseViolation},
		{"violation appealed by its seller", TopicDisputeAppealed, caseViolation},
	} {
		t.Run(tc.name, func(t *testing.T) {
			got, err := BuildNotifications(ExchangePlatformEvents, tc.key, casePayloadOf(t, tc.kind, map[string]any{"action": "seller"}), "m")
			if err != nil || len(got) != 0 {
				t.Fatalf("got %v, %v; want none, nil", got, err)
			}
		})
	}
}

func TestBuild_CaseEvents_FreeTextNeverCopied(t *testing.T) {
	got, err := BuildNotifications(ExchangePlatformEvents, TopicDisputeSellerResponded, casePayloadOf(t, caseOrderDispute, map[string]any{
		"action": "I refuse, call me on 0901234567", "reason": "<script>", "outcome": "Favor Buyer!", "decided_via": "x y"}), "m")
	if err != nil {
		t.Fatal(err)
	}
	assertNotifications(t, got, []want{{buyerID, TopicDisputeSellerResponded, caseData("buyer", nil)}}, "m")
}

func TestBuild_CaseEvents_BadPayload_ErrPermanent(t *testing.T) {
	for _, tc := range []struct {
		name  string
		key   string
		kind  string
		extra map[string]any
	}{
		{"no case_no", TopicDisputeOpened, caseOrderDispute, map[string]any{"case_no": ""}},
		{"malformed case_no", TopicDisputeOpened, caseOrderDispute, map[string]any{"case_no": "DSP-<b>"}},
		{"no seller", TopicDisputeOpened, caseOrderDispute, map[string]any{"seller_id": uuid.Nil}},
		{"unknown case kind", TopicDisputeOpened, "refund", nil},
		{"seller response without buyer", TopicDisputeSellerResponded, caseOrderDispute, map[string]any{"buyer_id": nil}},
		{"decided dispute without buyer", TopicDisputeDecided, caseOrderDispute, map[string]any{"buyer_id": nil}},
		{"appeal by nobody", TopicDisputeAppealed, caseOrderDispute, map[string]any{"action": ""}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if _, err := BuildNotifications(ExchangePlatformEvents, tc.key, casePayloadOf(t, tc.kind, tc.extra), "m"); !errors.Is(err, ErrPermanent) {
				t.Fatalf("err = %v, want ErrPermanent", err)
			}
		})
	}
	if _, err := BuildNotifications(ExchangePlatformEvents, TopicDisputeOpened, []byte("{"), "m"); !errors.Is(err, ErrPermanent) {
		t.Fatalf("bad JSON: %v, want ErrPermanent", err)
	}
}
