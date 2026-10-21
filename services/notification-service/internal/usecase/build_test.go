package usecase

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"reflect"
	"sort"
	"testing"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/entity"
)

var (
	clientID = uuid.MustParse("11111111-1111-1111-1111-111111111111")
	freelA   = uuid.MustParse("22222222-2222-2222-2222-222222222222")
	freelB   = uuid.MustParse("33333333-3333-3333-3333-333333333333")
	jobID    = uuid.MustParse("44444444-4444-4444-4444-444444444444")
	propID   = uuid.MustParse("55555555-5555-5555-5555-555555555555")
	ownerID  = uuid.MustParse("66666666-6666-6666-6666-666666666666")
	assetID  = uuid.MustParse("77777777-7777-7777-7777-777777777777")
)

// payload marshals m; tests spell the producer's JSON contract with plain maps.
func payload(t *testing.T, m map[string]any) []byte {
	t.Helper()
	b, err := json.Marshal(m)
	if err != nil {
		t.Fatal(err)
	}
	return b
}

func proposalPayload(t *testing.T) []byte {
	return payload(t, map[string]any{
		"event_id": "e1", "schema_version": 1, "job_id": jobID, "job_title": "Landing page",
		"client_id": clientID, "proposal_id": propID, "freelancer_id": freelA,
		"occurred_at": "2026-10-19T10:00:00Z",
	})
}

func closedPayload(t *testing.T, closedBy, reason string, applicants []uuid.UUID) []byte {
	m := map[string]any{
		"event_id": "e2", "schema_version": 1, "job_id": jobID, "job_title": "Landing page",
		"client_id": clientID, "closed_by": closedBy, "applicant_ids": applicants,
		"occurred_at": "2026-10-19T10:00:00Z",
	}
	if reason != "" {
		m["reason"] = reason
	}
	return payload(t, m)
}

func keysOf(m map[string]any) []string {
	ks := make([]string, 0, len(m))
	for k := range m {
		ks = append(ks, k)
	}
	sort.Strings(ks)
	return ks
}

type want struct {
	recipient uuid.UUID
	kind      string
	data      map[string]any
}

func assertNotifications(t *testing.T, got []entity.Notification, wants []want, sourceID string) {
	t.Helper()
	if len(got) != len(wants) {
		t.Fatalf("got %d notifications, want %d: %+v", len(got), len(wants), got)
	}
	for i, w := range wants {
		n := got[i]
		if n.RecipientID != w.recipient || n.Kind != w.kind {
			t.Errorf("#%d: recipient/kind = %s/%s, want %s/%s", i, n.RecipientID, n.Kind, w.recipient, w.kind)
		}
		if !reflect.DeepEqual(n.Data, w.data) {
			t.Errorf("#%d %s: data = %v, want %v", i, w.kind, n.Data, w.data)
		}
		if n.SourceEventID != sourceID {
			t.Errorf("#%d: source_event_id = %q, want %q", i, n.SourceEventID, sourceID)
		}
	}
}

// One row per line of the mapping table in spec section 3.
func TestBuildNotifications_Table(t *testing.T) {
	jobData := map[string]any{"job_id": jobID.String(), "job_title": "Landing page"}
	withProposal := map[string]any{"job_id": jobID.String(), "job_title": "Landing page", "proposal_id": propID.String()}
	cases := []struct {
		name, exchange, key string
		payload             []byte
		wants               []want
	}{
		{"proposal submitted", ExchangePlatformEvents, TopicProposalSubmitted, proposalPayload(t),
			[]want{{clientID, "job.proposal_submitted", withProposal}}},
		{"proposal withdrawn", ExchangePlatformEvents, TopicProposalWithdrawn, proposalPayload(t),
			[]want{{clientID, "job.proposal_withdrawn", withProposal}}},
		{"closed by owner", ExchangePlatformEvents, TopicJobClosed, closedPayload(t, "owner", "", []uuid.UUID{freelA, freelB}),
			[]want{{freelA, "job.closed", jobData}, {freelB, "job.closed", jobData}}},
		{"closed by moderation", ExchangePlatformEvents, TopicJobClosed, closedPayload(t, "moderation", "spam", []uuid.UUID{freelA}),
			[]want{
				{freelA, "job.closed", jobData},
				{clientID, "job.removed_by_moderation", map[string]any{"job_id": jobID.String(), "job_title": "Landing page", "reason": "spam"}},
			}},
		{"detection completed", ExchangeAssetEvents, TopicDetectionCompleted,
			payload(t, map[string]any{"asset_id": assetID, "owner_id": ownerID, "verdict": "PENDING_REVIEW", "level": "very_high"}),
			[]want{{ownerID, "asset.detection_completed", map[string]any{"asset_id": assetID.String(), "verdict": "PENDING_REVIEW", "level": "very_high"}}}},
		{"registry confirmed with tx", ExchangeAssetEvents, TopicRegistryConfirmed,
			payload(t, map[string]any{"asset_id": assetID, "owner_id": ownerID, "tx_hash": "0xabc"}),
			[]want{{ownerID, "asset.registry_confirmed", map[string]any{"asset_id": assetID.String(), "tx_hash": "0xabc", "error": ""}}}},
		{"registry confirmed carries tx and error", ExchangeAssetEvents, TopicRegistryConfirmed,
			payload(t, map[string]any{"asset_id": assetID, "owner_id": ownerID, "tx_hash": "0xabc", "error": "reverted"}),
			[]want{{ownerID, "asset.registry_confirmed", map[string]any{"asset_id": assetID.String(), "tx_hash": "0xabc", "error": "reverted"}}}},
		{"registry confirmed with error", ExchangeAssetEvents, TopicRegistryConfirmed,
			payload(t, map[string]any{"asset_id": assetID, "owner_id": ownerID, "error": "reverted"}),
			[]want{{ownerID, "asset.registry_confirmed", map[string]any{"asset_id": assetID.String(), "tx_hash": "", "error": "reverted"}}}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			got, err := BuildNotifications(c.exchange, c.key, c.payload, "msg-1")
			if err != nil {
				t.Fatalf("unexpected error: %v", err)
			}
			assertNotifications(t, got, c.wants, "msg-1")
		})
	}
}

func TestBuildNotifications_ModerationClose_ApplicantsPlusClient(t *testing.T) {
	got, err := BuildNotifications(ExchangePlatformEvents, TopicJobClosed,
		closedPayload(t, "moderation", "off-platform payment", []uuid.UUID{freelA, freelB}), "m")
	if err != nil {
		t.Fatal(err)
	}
	recipients := map[uuid.UUID]string{}
	for _, n := range got {
		recipients[n.RecipientID] = n.Kind
	}
	wantRecipients := map[uuid.UUID]string{freelA: "job.closed", freelB: "job.closed", clientID: "job.removed_by_moderation"}
	if !reflect.DeepEqual(recipients, wantRecipients) || len(got) != 3 {
		t.Fatalf("recipients = %v (%d rows), want %v", recipients, len(got), wantRecipients)
	}
}

func TestBuildNotifications_OwnerClose_ApplicantsOnly(t *testing.T) {
	got, err := BuildNotifications(ExchangePlatformEvents, TopicJobClosed,
		closedPayload(t, "owner", "", []uuid.UUID{freelA}), "m")
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != 1 || got[0].RecipientID != freelA || got[0].Kind != "job.closed" {
		t.Fatalf("owner close must notify the applicant only, got %+v", got)
	}
}

func TestBuildNotifications_EmptyApplicants_None(t *testing.T) {
	got, err := BuildNotifications(ExchangePlatformEvents, TopicJobClosed, closedPayload(t, "owner", "", []uuid.UUID{}), "m")
	if err != nil || len(got) != 0 {
		t.Fatalf("owner close without applicants: got %v, %v; want no rows and no error", got, err)
	}
	// A moderator removal with nobody to tell but the client still tells the client.
	got, err = BuildNotifications(ExchangePlatformEvents, TopicJobClosed, closedPayload(t, "moderation", "spam", []uuid.UUID{}), "m")
	if err != nil || len(got) != 1 || got[0].RecipientID != clientID || got[0].Kind != "job.removed_by_moderation" {
		t.Fatalf("moderation close without applicants: got %+v, %v; want the client only", got, err)
	}
}

func TestBuildNotifications_BadJSONOrUnknownKey_ErrPermanent(t *testing.T) {
	cases := []struct {
		name, exchange, key string
		payload             []byte
	}{
		{"bad json job", ExchangePlatformEvents, TopicProposalSubmitted, []byte(`nope`)},
		{"bad json asset", ExchangeAssetEvents, TopicDetectionCompleted, []byte(`nope`)},
		{"json array", ExchangePlatformEvents, TopicJobClosed, []byte(`[1]`)},
		{"applicant id not a uuid", ExchangePlatformEvents, TopicJobClosed,
			[]byte(`{"job_id":"` + jobID.String() + `","client_id":"` + clientID.String() + `","closed_by":"owner","applicant_ids":["x"]}`)},
		{"unknown key", ExchangePlatformEvents, "job.something_else", proposalPayload(t)},
		{"unknown asset key", ExchangeAssetEvents, "asset.uploaded", payload(t, map[string]any{"asset_id": assetID, "owner_id": ownerID})},
		{"proposal without client", ExchangePlatformEvents, TopicProposalSubmitted, payload(t, map[string]any{"job_id": jobID, "job_title": "x"})},
		{"moderation without client", ExchangePlatformEvents, TopicJobClosed,
			payload(t, map[string]any{"job_id": jobID, "closed_by": "moderation", "applicant_ids": []uuid.UUID{freelA}})},
		{"detection without owner", ExchangeAssetEvents, TopicDetectionCompleted, payload(t, map[string]any{"asset_id": assetID})},
		{"owner is not a uuid", ExchangeAssetEvents, TopicRegistryConfirmed, payload(t, map[string]any{"asset_id": assetID, "owner_id": "u-9"})},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			got, err := BuildNotifications(c.exchange, c.key, c.payload, "m")
			if !errors.Is(err, ErrPermanent) || len(got) != 0 {
				t.Fatalf("got %v, %v; want ErrPermanent and no rows", got, err)
			}
		})
	}
}

func TestBuildNotifications_MissingMessageID_StableHashFallback(t *testing.T) {
	body := proposalPayload(t)
	sum := sha256.Sum256(append([]byte(ExchangePlatformEvents+"|"+TopicProposalSubmitted+"|"), body...))
	wantID := hex.EncodeToString(sum[:])

	a, err := BuildNotifications(ExchangePlatformEvents, TopicProposalSubmitted, body, "")
	if err != nil {
		t.Fatal(err)
	}
	b, _ := BuildNotifications(ExchangePlatformEvents, TopicProposalSubmitted, body, "")
	if a[0].SourceEventID != wantID || b[0].SourceEventID != wantID {
		t.Fatalf("fallback id = %q / %q, want sha256 hex %q", a[0].SourceEventID, b[0].SourceEventID, wantID)
	}
	other, _ := BuildNotifications(ExchangePlatformEvents, TopicProposalWithdrawn, body, "")
	if other[0].SourceEventID == wantID {
		t.Fatal("the routing key must be part of the hash")
	}
	given, _ := BuildNotifications(ExchangePlatformEvents, TopicProposalSubmitted, body, "outbox-row-id")
	if given[0].SourceEventID != "outbox-row-id" {
		t.Fatalf("a message id must be used verbatim, got %q", given[0].SourceEventID)
	}
}

// D3: only the listed keys leave the payload. A producer that starts sending more (an nda job's
// description, a cover letter, a price) must not see it stored or pushed.
func TestBuildNotifications_DataOnlyAllowlistedKeys(t *testing.T) {
	wantKeys := map[string][]string{
		"job.proposal_submitted":    {"job_id", "job_title", "proposal_id"},
		"job.closed":                {"job_id", "job_title"},
		"job.removed_by_moderation": {"job_id", "job_title", "reason"},
		"asset.detection_completed": {"asset_id", "level", "verdict"},
		"asset.registry_confirmed":  {"asset_id", "error", "tx_hash"},
	}
	cases := []struct {
		name, exchange, key string
		base                map[string]any
	}{
		{"proposal", ExchangePlatformEvents, TopicProposalSubmitted,
			map[string]any{"job_id": jobID, "job_title": "t", "proposal_id": propID}},
		{"closed", ExchangePlatformEvents, TopicJobClosed,
			map[string]any{"job_id": jobID, "job_title": "t", "closed_by": "owner", "applicant_ids": []uuid.UUID{freelA}}},
		{"removed by moderation", ExchangePlatformEvents, TopicJobClosed,
			map[string]any{"job_id": jobID, "job_title": "t", "closed_by": "moderation", "reason": "r", "applicant_ids": []uuid.UUID{freelA}}},
		{"detection", ExchangeAssetEvents, TopicDetectionCompleted,
			map[string]any{"asset_id": assetID, "owner_id": ownerID, "verdict": "v", "level": "l"}},
		{"registry", ExchangeAssetEvents, TopicRegistryConfirmed,
			map[string]any{"asset_id": assetID, "owner_id": ownerID, "tx_hash": "0x", "error": "e"}},
	}
	banned := map[string]any{"description": "secret", "cover_letter": "secret", "budget_vnd": 1, "freelancer_id": freelA, "client_id": clientID}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			m := map[string]any{}
			for k, v := range banned {
				m[k] = v
			}
			for k, v := range c.base {
				m[k] = v
			}
			got, err := BuildNotifications(c.exchange, c.key, payload(t, m), "m")
			if err != nil || len(got) == 0 {
				t.Fatalf("got %v, %v", got, err)
			}
			for _, n := range got {
				if ks := keysOf(n.Data); !reflect.DeepEqual(ks, wantKeys[n.Kind]) {
					t.Errorf("%s: data keys = %v, want %v", n.Kind, ks, wantKeys[n.Kind])
				}
			}
		})
	}
}
