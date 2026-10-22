package usecase

import (
	"errors"
	"testing"

	"github.com/google/uuid"
)

// Đợt 3 part B (plan 2026-10-22-dot3-phan-b, Q16): a terminated contract, the other party's reply and a
// reopened job. Ids and field names only, never the reason, the explanation or the deadline.

func TestBuild_TerminationEvents_OneEachRecipient_NoReason(t *testing.T) {
	contractID := uuid.MustParse("77777777-7777-7777-7777-777777777777")
	data := map[string]any{"job_id": jobID.String(), "job_title": "Landing page", "contract_id": contractID.String(), "version": "2"}
	for _, key := range []string{TopicContractTerminated, TopicContractTerminationResponse} {
		got, err := BuildNotifications(ExchangePlatformEvents, key,
			dot1Payload(t, map[string]any{"contract_id": contractID, "version": 2, "recipient_ids": []uuid.UUID{clientID},
				"reason_code": "late", "explanation": "secret"}), "msg-t")
		if err != nil {
			t.Fatalf("%s: %v", key, err)
		}
		assertNotifications(t, got, []want{{clientID, key, data}}, "msg-t")
	}
}

func TestBuild_TerminationEvent_NoContractID_Permanent(t *testing.T) {
	for _, key := range []string{TopicContractTerminated, TopicContractTerminationResponse} {
		_, err := BuildNotifications(ExchangePlatformEvents, key, dot1Payload(t, map[string]any{"recipient_ids": []uuid.UUID{freelA}}), "m")
		if !errors.Is(err, ErrPermanent) {
			t.Fatalf("%s without contract_id: %v, want ErrPermanent", key, err)
		}
	}
}

func TestBuild_JobReopened_EachLiveApplicant(t *testing.T) {
	got, err := BuildNotifications(ExchangePlatformEvents, TopicJobReopened,
		dot1Payload(t, map[string]any{"revision": 4, "changed_fields": []string{"deadline"}, "important": true,
			"applicant_ids": []uuid.UUID{freelA, freelB}, "deadline": "2030-01-31"}), "msg-r")
	if err != nil {
		t.Fatal(err)
	}
	data := map[string]any{"job_id": jobID.String(), "job_title": "Landing page", "fields": "deadline", "important": "1"}
	assertNotifications(t, got, []want{{freelA, "job.reopened", data}, {freelB, "job.reopened", data}}, "msg-r")

	same, err := BuildNotifications(ExchangePlatformEvents, TopicJobReopened,
		dot1Payload(t, map[string]any{"changed_fields": []string{}, "important": false, "applicant_ids": []uuid.UUID{freelA}}), "msg-s")
	if err != nil {
		t.Fatal(err)
	}
	assertNotifications(t, same, []want{{freelA, "job.reopened",
		map[string]any{"job_id": jobID.String(), "job_title": "Landing page", "fields": "", "important": ""}}}, "msg-s")
}
