package consumer

import (
	"encoding/json"
	"testing"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/usecase"
)

func TestDecodeFanout_ChatEvent_RecipientGetsTypedPayload(t *testing.T) {
	to, conv, from := uuid.New(), uuid.New(), uuid.New()
	raw, _ := json.Marshal(fanoutMessage{RecipientID: to, Type: "chat.event", ConversationID: conv, From: from, Event: usecase.ChatEventTyping})
	recipient, body, err := decodeFanout(raw)
	if err != nil || recipient != to.String() {
		t.Fatalf("decode: %v", err)
	}
	var got struct {
		Type           string    `json:"type"`
		ConversationID uuid.UUID `json:"conversation_id"`
		From           uuid.UUID `json:"from"`
	}
	if err := json.Unmarshal(body, &got); err != nil || got.Type != usecase.ChatEventTyping || got.ConversationID != conv || got.From != from {
		t.Fatalf("payload %s: %v", body, err)
	}
}

func TestDecodeFanout_ChatEventUnknownOrIncomplete_Rejected(t *testing.T) {
	for _, m := range []fanoutMessage{
		{RecipientID: uuid.New(), Type: "chat.event", ConversationID: uuid.New(), From: uuid.New(), Event: "chat.evil"},
		{RecipientID: uuid.New(), Type: "chat.event", ConversationID: uuid.New(), Event: usecase.ChatEventTyping},
		{Type: "chat.event", ConversationID: uuid.New(), From: uuid.New(), Event: usecase.ChatEventTyping},
	} {
		raw, _ := json.Marshal(m)
		if _, _, err := decodeFanout(raw); err == nil {
			t.Fatalf("accepted %+v", m)
		}
	}
}
