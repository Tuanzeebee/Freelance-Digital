package consumer

import (
	"context"
	"encoding/json"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/usecase"
)

func sampleNotification() entity.Notification {
	return entity.Notification{
		ID:            uuid.New(),
		RecipientID:   uuid.New(),
		Kind:          "job.closed",
		Data:          map[string]any{"job_id": "j-1", "job_title": "<b>Logo</b> ✨"},
		SourceEventID: "outbox-row-1",
		CreatedAt:     time.Date(2026, 10, 19, 8, 30, 0, 123456789, time.UTC),
	}
}
func TestFanout_NotificationReadChange_RecipientOnly(t *testing.T) {
	id := uuid.New()
	raw, _ := json.Marshal(fanoutMessage{Type: "notifications.changed", RecipientID: id})
	recipient, body, err := decodeFanout(raw)
	if err != nil || recipient != id.String() || string(body) != `{"type":"notifications.changed"}` {
		t.Fatal("bad notification read fanout")
	}
	raw, _ = json.Marshal(fanoutMessage{Type: "notifications.changed"})
	if _, _, err := decodeFanout(raw); err == nil {
		t.Fatal("missing recipient accepted")
	}
}

func TestFanout_PayloadRoundTrip(t *testing.T) {
	n := sampleNotification()
	body, err := encodeFanout(n)
	if err != nil {
		t.Fatal(err)
	}
	var wire map[string]json.RawMessage
	if err := json.Unmarshal(body, &wire); err != nil || len(wire) != 2 || wire["recipient_id"] == nil || wire["notification"] == nil {
		t.Fatalf("published body must be exactly {recipient_id, notification}: %s (%v)", body, err)
	}

	recipient, payload, err := decodeFanout(body)
	if err != nil {
		t.Fatal(err)
	}
	if recipient != n.RecipientID.String() {
		t.Fatalf("recipient %q, want %q", recipient, n.RecipientID)
	}
	var msg struct {
		Type         string                     `json:"type"`
		Notification map[string]json.RawMessage `json:"notification"`
	}
	if err := json.Unmarshal(payload, &msg); err != nil {
		t.Fatalf("socket payload is not JSON: %s", payload)
	}
	want, _ := json.Marshal(n)
	var wantFields map[string]json.RawMessage
	_ = json.Unmarshal(want, &wantFields)
	if msg.Type != "notification" || len(msg.Notification) != len(wantFields) {
		t.Fatalf("socket payload %s, want type=notification with the fields of %s", payload, want)
	}
	for k, v := range wantFields {
		if string(msg.Notification[k]) != string(v) {
			t.Fatalf("notification.%s = %s, want %s", k, msg.Notification[k], v)
		}
	}
}

func TestFanout_BadBody_Rejected(t *testing.T) {
	for _, body := range []string{`not json`, `{"recipient_id":"nope","notification":{}}`, `{"recipient_id":"` + uuid.NewString() + `"}`} {
		if _, _, err := decodeFanout([]byte(body)); err == nil {
			t.Fatalf("%s: want an error", body)
		}
	}
}

type broadcast struct{ user, payload string }

type fakeBroadcaster chan broadcast

func (f fakeBroadcaster) Broadcast(user string, payload []byte) {
	f <- broadcast{user, string(payload)}
}

// Needs TEST_RABBITMQ_URL (a disposable broker). Two RunFanout loops stand for two pods: each has
// its own queue, so a notification pushed once reaches both.
func TestRunFanout_TwoPods_BothBroadcast(t *testing.T) {
	url := os.Getenv("TEST_RABBITMQ_URL")
	if url == "" {
		// CI=true (GitHub Actions): a missing service is a failure, not a skip.
		if os.Getenv("CI") != "" {
			t.Fatal("TEST_RABBITMQ_URL not set")
		}
		t.Skip("TEST_RABBITMQ_URL not set")
	}
	ctx, cancel := context.WithCancel(context.Background())
	pods := []fakeBroadcaster{make(fakeBroadcaster, 64), make(fakeBroadcaster, 64)}
	done := make(chan struct{}, len(pods))
	for _, b := range pods {
		go func(b fakeBroadcaster) { RunFanout(ctx, url, b); done <- struct{}{} }(b)
	}
	t.Cleanup(func() {
		cancel()
		for range pods {
			<-done
		}
	})

	pub := NewFanoutPublisher(url)
	n := sampleNotification()
	_, want, _ := decodeFanout(mustEncode(t, n))
	// a push made before a pod's queue is bound is lost (by design), so push until both have one
	got := make([]bool, len(pods))
	deadline := time.After(10 * time.Second)
	for !got[0] || !got[1] {
		pub.Push(ctx, n)
		for i, b := range pods {
			select {
			case m := <-b:
				if m.user != n.RecipientID.String() || m.payload != string(want) {
					t.Fatalf("pod %d got %+v, want %s for %s", i, m, want, n.RecipientID)
				}
				got[i] = true
			case <-time.After(100 * time.Millisecond):
			case <-deadline:
				t.Fatalf("pods that received the push: %v", got)
			}
		}
	}
}

func mustEncode(t *testing.T, n entity.Notification) []byte {
	t.Helper()
	b, err := encodeFanout(n)
	if err != nil {
		t.Fatal(err)
	}
	return b
}

func TestDecodeFanout_BoardChanged_SocketMessage(t *testing.T) {
	to, contractID := uuid.New(), uuid.New()
	body, err := encodeSignal(usecase.Signal{RecipientID: to, ContractID: contractID, Type: "board.changed"})
	if err != nil {
		t.Fatal(err)
	}
	user, payload, err := decodeFanout(body)
	if err != nil {
		t.Fatal(err)
	}
	if user != to.String() || string(payload) != `{"type":"board.changed","contract_id":"`+contractID.String()+`"}` {
		t.Fatalf("user %q payload %s", user, payload)
	}
	for _, bad := range []string{`{"type":"board.changed","contract_id":"` + contractID.String() + `"}`,
		`{"type":"board.changed","recipient_id":"` + to.String() + `"}`,
		`{"type":"mystery","recipient_id":"` + to.String() + `","contract_id":"` + contractID.String() + `"}`} {
		if _, _, err := decodeFanout([]byte(bad)); err == nil {
			t.Errorf("%s: want an error", bad)
		}
	}
}

func TestDecodeFanout_OldNotificationBody_Unchanged(t *testing.T) {
	n := sampleNotification()
	raw, _ := json.Marshal(n)
	old := `{"recipient_id":"` + n.RecipientID.String() + `","notification":` + string(raw) + `}` // no "type" key
	user, payload, err := decodeFanout([]byte(old))
	if err != nil || user != n.RecipientID.String() || !strings.HasPrefix(string(payload), `{"type":"notification","notification":`) {
		t.Fatalf("old body: %q %s %v", user, payload, err)
	}
}
