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
