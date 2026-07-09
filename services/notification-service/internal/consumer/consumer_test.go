package consumer

import (
	"encoding/json"
	"testing"
)

func TestBuildNotification_DetectionEvent(t *testing.T) {
	payload := []byte(`{"asset_id":"a-1","owner_id":"u-9","verdict":"PENDING_REVIEW","level":"very_high"}`)
	owner, msg, err := BuildNotification(TopicDetectionCompleted, payload)
	if err != nil {
		t.Fatalf("unexpected err: %v", err)
	}
	if owner != "u-9" {
		t.Fatalf("wrong recipient: %s", owner)
	}
	var n Notification
	if err := json.Unmarshal(msg, &n); err != nil {
		t.Fatalf("message not JSON: %v", err)
	}
	if n.Type != TopicDetectionCompleted || n.Verdict != "PENDING_REVIEW" || n.Level != "very_high" || n.AssetID != "a-1" {
		t.Fatalf("bad notification: %+v", n)
	}
	if n.Timestamp == "" {
		t.Fatal("timestamp required")
	}
}

func TestBuildNotification_RegistryEventCarriesTxAndError(t *testing.T) {
	payload := []byte(`{"asset_id":"a-1","owner_id":"u-9","tx_hash":"0xabc","error":"reverted"}`)
	owner, msg, err := BuildNotification(TopicRegistryConfirmed, payload)
	if err != nil || owner != "u-9" {
		t.Fatalf("unexpected: %v %s", err, owner)
	}
	var n Notification
	_ = json.Unmarshal(msg, &n)
	if n.TxHash != "0xabc" || n.Error != "reverted" {
		t.Fatalf("tx/error not forwarded: %+v", n)
	}
}

func TestBuildNotification_RejectsMissingOwnerAndBadJSON(t *testing.T) {
	if _, _, err := BuildNotification(TopicDetectionCompleted, []byte(`{"asset_id":"a-1"}`)); err == nil {
		t.Fatal("missing owner_id must error")
	}
	if _, _, err := BuildNotification(TopicDetectionCompleted, []byte(`nope`)); err == nil {
		t.Fatal("malformed payload must error")
	}
}
