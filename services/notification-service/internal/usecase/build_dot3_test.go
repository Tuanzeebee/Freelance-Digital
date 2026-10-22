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

// Đợt 3 part C (plan 2026-10-22-dot3-phan-c, Q9): a start plan and a progress update tell the client; a
// reminder the freelancer, a warning both. The kind, level and milestone, never a date or a note.

func TestBuild_ProgressEvents_ClientTold_NoNote(t *testing.T) {
	contractID := uuid.MustParse("77777777-7777-7777-7777-777777777777")
	data := map[string]any{"job_id": jobID.String(), "job_title": "Landing page", "contract_id": contractID.String(), "version": "1"}
	for _, key := range []string{TopicContractStartPlanned, TopicContractProgress} {
		got, err := BuildNotifications(ExchangePlatformEvents, key,
			dot1Payload(t, map[string]any{"contract_id": contractID, "version": 1, "recipient_ids": []uuid.UUID{clientID},
				"note": "secret", "start_date": "2030-01-02"}), "msg-p")
		if err != nil {
			t.Fatalf("%s: %v", key, err)
		}
		assertNotifications(t, got, []want{{clientID, key, data}}, "msg-p")
	}
}

func TestBuild_ReminderEvents_KindLevelMilestone(t *testing.T) {
	contractID := uuid.MustParse("77777777-7777-7777-7777-777777777777")
	base := map[string]any{"job_id": jobID.String(), "job_title": "Landing page", "contract_id": contractID.String(), "version": "1"}
	with := func(extra map[string]any) map[string]any {
		out := map[string]any{}
		for k, v := range base {
			out[k] = v
		}
		for k, v := range extra {
			out[k] = v
		}
		return out
	}
	got, err := BuildNotifications(ExchangePlatformEvents, TopicContractReminder,
		dot1Payload(t, map[string]any{"contract_id": contractID, "version": 1, "recipient_ids": []uuid.UUID{freelA},
			"reminder": "start_due", "level": 1, "note": "secret"}), "msg-1")
	if err != nil {
		t.Fatal(err)
	}
	assertNotifications(t, got, []want{{freelA, TopicContractReminder, with(map[string]any{"reminder": "start_due", "level": "1", "milestone_seq": "0"})}}, "msg-1")

	got, err = BuildNotifications(ExchangePlatformEvents, TopicContractOverdue,
		dot1Payload(t, map[string]any{"contract_id": contractID, "version": 1, "recipient_ids": []uuid.UUID{clientID, freelA},
			"reminder": "milestone_overdue", "level": 2, "milestone_seq": 2}), "msg-2")
	if err != nil {
		t.Fatal(err)
	}
	d := with(map[string]any{"reminder": "milestone_overdue", "level": "2", "milestone_seq": "2"})
	assertNotifications(t, got, []want{{clientID, TopicContractOverdue, d}, {freelA, TopicContractOverdue, d}}, "msg-2")
}

func TestBuild_ReminderEvent_NoKind_Permanent(t *testing.T) {
	contractID := uuid.New()
	for _, key := range []string{TopicContractReminder, TopicContractOverdue} {
		_, err := BuildNotifications(ExchangePlatformEvents, key, dot1Payload(t, map[string]any{"contract_id": contractID,
			"recipient_ids": []uuid.UUID{freelA}, "level": 2}), "m")
		if !errors.Is(err, ErrPermanent) {
			t.Fatalf("%s without reminder: %v, want ErrPermanent", key, err)
		}
	}
	for _, key := range []string{TopicContractStartPlanned, TopicContractProgress, TopicContractReminder, TopicContractOverdue} {
		_, err := BuildNotifications(ExchangePlatformEvents, key, dot1Payload(t, map[string]any{"recipient_ids": []uuid.UUID{freelA},
			"reminder": "start_due"}), "m")
		if !errors.Is(err, ErrPermanent) {
			t.Fatalf("%s without contract_id: %v, want ErrPermanent", key, err)
		}
	}
}
