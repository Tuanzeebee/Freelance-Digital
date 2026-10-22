package usecase

import (
	"errors"
	"testing"

	"github.com/google/uuid"
)

// Wave 2 contract events (spec 2026-10-21-dot2 D12): one notification per recipient_ids entry.

func TestBuild_ContractEvents_OneEachRecipient(t *testing.T) {
	contractID := uuid.MustParse("77777777-7777-7777-7777-777777777777")
	data := map[string]any{"job_id": jobID.String(), "job_title": "Landing page", "contract_id": contractID.String(), "version": "3"}
	for _, key := range []string{TopicContractSent, TopicContractChanged, TopicContractPartySigned, TopicContractSigned,
		TopicContractDeclined, TopicContractCancelled} {
		got, err := BuildNotifications(ExchangePlatformEvents, key,
			dot1Payload(t, map[string]any{"contract_id": contractID, "version": 3, "recipient_ids": []uuid.UUID{freelA, freelB},
				"legal_name": "secret", "amount_vnd": 5000000}), "msg-c")
		if err != nil {
			t.Fatalf("%s: %v", key, err)
		}
		assertNotifications(t, got, []want{{freelA, key, data}, {freelB, key, data}}, "msg-c")
	}
}

func TestBuild_ContractEvent_NoContractID_Permanent(t *testing.T) {
	_, err := BuildNotifications(ExchangePlatformEvents, TopicContractSigned,
		dot1Payload(t, map[string]any{"version": 1, "recipient_ids": []uuid.UUID{freelA}}), "msg-c")
	if !errors.Is(err, ErrPermanent) {
		t.Fatalf("no contract_id: %v, want ErrPermanent", err)
	}
}

// Wave 2 part B: job.board_changed is a signal for open board screens, never a notification.

func TestBuildSignals_BoardChanged_BothRecipients(t *testing.T) {
	contractID := uuid.MustParse("77777777-7777-7777-7777-777777777777")
	body := dot1Payload(t, map[string]any{"contract_id": contractID, "recipient_ids": []uuid.UUID{clientID, freelA}})
	got, err := BuildSignals(ExchangePlatformEvents, TopicBoardChanged, body)
	if err != nil {
		t.Fatal(err)
	}
	want := []Signal{{RecipientID: clientID, ContractID: contractID, Type: "board.changed"},
		{RecipientID: freelA, ContractID: contractID, Type: "board.changed"}}
	if len(got) != 2 || got[0] != want[0] || got[1] != want[1] {
		t.Fatalf("signals = %+v, want %+v", got, want)
	}
	// the same event makes no notification and is not an error
	if ns, err := BuildNotifications(ExchangePlatformEvents, TopicBoardChanged, body, "m"); err != nil || len(ns) != 0 {
		t.Fatalf("notifications for board_changed = %+v, %v; want none", ns, err)
	}
	// other events make no signal
	if sigs, err := BuildSignals(ExchangePlatformEvents, TopicContractSigned, body); err != nil || len(sigs) != 0 {
		t.Fatalf("signals for contract_signed = %+v, %v; want none", sigs, err)
	}
}

func TestBuildSignals_BoardChanged_NoContractID_Permanent(t *testing.T) {
	_, err := BuildSignals(ExchangePlatformEvents, TopicBoardChanged, dot1Payload(t, map[string]any{"recipient_ids": []uuid.UUID{freelA}}))
	if !errors.Is(err, ErrPermanent) {
		t.Fatalf("no contract_id: %v, want ErrPermanent", err)
	}
	if _, err = BuildSignals(ExchangePlatformEvents, TopicBoardChanged, []byte(`nope`)); !errors.Is(err, ErrPermanent) {
		t.Fatalf("bad JSON: %v, want ErrPermanent", err)
	}
}
