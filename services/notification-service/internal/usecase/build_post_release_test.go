package usecase

import "testing"

// ADR-053: a post-release claim is routed like an order dispute; case_kind tells the web which copy to use.
func TestBuild_PostReleaseEvents_RouteLikeOrderDisputes(t *testing.T) {
	pr := func(role string, over map[string]any) map[string]any {
		over2 := map[string]any{"case_kind": casePostRelease}
		for k, v := range over {
			over2[k] = v
		}
		return caseData(role, over2)
	}
	for _, tc := range []struct {
		name  string
		key   string
		extra map[string]any
		wants []want
	}{
		{"opened tells the seller", TopicDisputeOpened, nil,
			[]want{{sellerID, TopicDisputeOpened, pr("seller", nil)}}},
		{"resolved tells both, without the amount", TopicDisputeResolved, map[string]any{"outcome": "favor_buyer", "amount": "5000"},
			[]want{
				{buyerID, TopicDisputeResolved, pr("buyer", map[string]any{"outcome": "favor_buyer"})},
				{sellerID, TopicDisputeResolved, pr("seller", map[string]any{"outcome": "favor_buyer"})},
			}},
		{"buyer withdrew: the seller", TopicDisputeWithdrawn, nil,
			[]want{{sellerID, TopicDisputeWithdrawn, pr("seller", nil)}}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			got, err := BuildNotifications(ExchangePlatformEvents, tc.key, casePayloadOf(t, casePostRelease, tc.extra), "msg-1")
			if err != nil {
				t.Fatal(err)
			}
			assertNotifications(t, got, tc.wants, "msg-1")
		})
	}
}
